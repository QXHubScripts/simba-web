import json, time, base64, requests, os, sqlite3
from flask import Flask, request, jsonify, send_from_directory, session
from flask_cors import CORS

app = Flask(__name__, static_folder='.', static_url_path='')
app.secret_key = 'simba_super_secret_key_change_me'
CORS(app, supports_credentials=True)

SWITCH_CLIENT_ID     = "98f7e42c2e3a4f86a74eb43fbb41ed39"
SWITCH_CLIENT_SECRET = "0a2449a2-001a-451e-afec-3e812901c4d7"
ANDROID_CLIENT_ID    = "3f69e56c7649492c8cc29f1af08a8a12"
ANDROID_CLIENT_SECRET = "b51ee9cb12234f50a69efa67ef53812e"

TOKEN_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/token"
DEVICE_AUTH_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/deviceAuthorization"
EXCHANGE_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/exchange"
PARTY_BASE = "https://party-service-prod.ol.epicgames.com/party/api/v1/Fortnite"

# --- Robust Database Path ---
def get_db_path():
    # If Render mounted the disk, use it. Otherwise, fall back to local file.
    if os.path.exists('/data'):
        return '/data/users.db'
    return 'users.db'

def init_db():
    try:
        conn = sqlite3.connect(get_db_path())
        c = conn.cursor()
        c.execute('''CREATE TABLE IF NOT EXISTS users
                     (session_id TEXT PRIMARY KEY, device_auth TEXT)''')
        conn.commit()
        conn.close()
        print(f"Database connected at {get_db_path()}")
    except Exception as e:
        print(f"Database error: {e}")

init_db()

def basic(cid, csec):
    return "basic " + base64.b64encode(f"{cid}:{csec}".encode()).decode()

@app.route('/')
def serve_index():
    return send_from_directory('.', 'index.html')

@app.route('/api/login', methods=['GET'])
def start_login():
    r = requests.post(TOKEN_URL, headers={"Authorization": basic(SWITCH_CLIENT_ID, SWITCH_CLIENT_SECRET)}, 
                      data={"grant_type": "client_credentials"})
    ct = r.json()["access_token"]
    
    r = requests.post(DEVICE_AUTH_URL, headers={"Authorization": f"bearer {ct}"})
    dev = r.json()
    
    return jsonify({
        "url": dev['verification_uri_complete'],
        "code": dev['device_code']
    })

@app.route('/api/poll', methods=['POST'])
def poll_login():
    data = request.get_json()
    dev_code = data.get('code')
    
    r = requests.post(TOKEN_URL, headers={"Authorization": basic(SWITCH_CLIENT_ID, SWITCH_CLIENT_SECRET)}, 
                      data={"grant_type": "device_code", "device_code": dev_code})
    j = r.json()
    
    if "access_token" in j:
        r = requests.get(EXCHANGE_URL, headers={"Authorization": f"bearer {j['access_token']}"})
        ex_code = r.json()["code"]
        
        r = requests.post(TOKEN_URL, headers={"Authorization": basic(ANDROID_CLIENT_ID, ANDROID_CLIENT_SECRET)}, 
                          data={"grant_type": "exchange_code", "exchange_code": ex_code})
        android_token = r.json()["access_token"]
        account_id = j["account_id"]
        
        r = requests.post(f"https://account-public-service-prod.ol.epicgames.com/account/api/public/account/{account_id}/deviceAuth", 
                          headers={"Authorization": f"bearer {android_token}"}, json={})
        da = r.json()
        
        auth_json = json.dumps({"device_id": da["deviceId"], "account_id": da["accountId"], "secret": da["secret"]})
        
        sid = os.urandom(16).hex()
        conn = sqlite3.connect(get_db_path())
        c = conn.cursor()
        c.execute("INSERT INTO users (session_id, device_auth) VALUES (?, ?)", (sid, auth_json))
        conn.commit()
        conn.close()
        
        session['user_sid'] = sid
        return jsonify({"status": "success", "account_id": account_id})
        
    elif "authorization_pending" in j.get("errorCode", ""):
        return jsonify({"status": "pending"})
    else:
        return jsonify({"status": "error", "message": j})

@app.route('/equip', methods=['POST'])
def equip():
    sid = session.get('user_sid')
    if not sid:
        return jsonify({"error": "Not logged in"}), 401
        
    conn = sqlite3.connect(get_db_path())
    c = conn.cursor()
    c.execute("SELECT device_auth FROM users WHERE session_id=?", (sid,))
    row = c.fetchone()
    conn.close()
    
    if not row:
        return jsonify({"error": "Session invalid"}), 401
        
    auth = json.loads(row[0])
    
    data = request.get_json()
    slot = data.get('slot')
    raw_id = data.get('id')
    styles = data.get('styles', ["0"])
    
    if not slot or not raw_id:
        return jsonify({"error": "Missing slot or id"}), 400
        
    item_id = raw_id.split(':')[-1].split('/')[-1].split('.')[0]
    
    r = requests.post(TOKEN_URL, headers={
        "Authorization": basic(ANDROID_CLIENT_ID, ANDROID_CLIENT_SECRET),
        "Content-Type": "application/x-www-form-urlencoded"
    }, data={"grant_type": "device_auth", **auth})
    token = r.json()["access_token"]
    account_id = auth["account_id"]

    session_epic = requests.Session()
    session_epic.headers.update({"Authorization": f"bearer {token}"})

    for attempt in range(50):
        try:
            r = session_epic.get(f"{PARTY_BASE}/user/{account_id}")
            party_data = r.json().get("current", [])
            if not party_data:
                return jsonify({"error": "Not in a party."}), 400
                
            party = party_data[0]
            me = next(m for m in party["members"] if m["account_id"] == account_id)

            loadout = json.loads(me["meta"].get("Default:MpLoadout1_j", '{"MpLoadout1":{"s":{}}}'))
            
            if slot == "outfit": 
                loadout["MpLoadout1"]["s"]["ac"] = {"i": item_id, "v": styles}
            elif slot == "pickaxe": 
                loadout["MpLoadout1"]["s"]["ap"] = {"i": item_id, "v": []}
            elif slot == "emote": 
                loadout["MpLoadout1"]["s"]["e0"] = {"i": item_id, "v": []}
            
            update = {"Default:MpLoadout1_j": json.dumps(loadout)}
            rev = int(me.get("revision", 0))

            r = session_epic.patch(f"{PARTY_BASE}/parties/{party['id']}/members/{account_id}/meta",
                json={"revision": rev, "update": update})

            if r.status_code == 204: return jsonify({"ok": True})
            elif r.status_code == 409: continue
            else: return jsonify({"error": "Epic API rejected."}), 500
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    return jsonify({"error": "Failed after 50 attempts"}), 500

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)