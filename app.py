import json, time, base64, requests, os, sqlite3
from flask import Flask, request, jsonify, send_from_directory, session
from flask_cors import CORS

app = Flask(__name__, static_folder='.', static_url_path='')

# --- Security Config ---
app.secret_key = os.environ.get('SECRET_KEY', 'fallback-dev-key-do-not-use-in-prod')
app.config.update(
    SESSION_COOKIE_SECURE=False,      # False for HTTP testing on phone
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
)

CORS(app, supports_credentials=True)

# --- Epic API Clients ---
SWITCH_CLIENT_ID     = "98f7e42c2e3a4f86a74eb43fbb41ed39"
SWITCH_CLIENT_SECRET = "0a2449a2-001a-451e-afec-3e812901c4d7"
ANDROID_CLIENT_ID    = "3f69e56c7649492c8cc29f1af08a8a12"
ANDROID_CLIENT_SECRET = "b51ee9cb12234f50a69efa67ef53812e"

TOKEN_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/token"
DEVICE_AUTH_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/deviceAuthorization"
EXCHANGE_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/exchange"
PARTY_BASE = "https://party-service-prod.ol.epicgames.com/party/api/v1/Fortnite"

# --- Database Setup ---
def get_db_path():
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

# --- Routes ---
@app.route('/')
def serve_index():
    return send_from_directory('.', 'index.html')

@app.route('/api/status', methods=['GET'])
def status():
    return jsonify({"logged_in": 'user_sid' in session})

@app.route('/api/logout', methods=['POST'])
def logout():
    sid = session.get('user_sid')
    if sid:
        conn = sqlite3.connect(get_db_path())
        c = conn.cursor()
        c.execute("DELETE FROM users WHERE session_id=?", (sid,))
        conn.commit()
        conn.close()
    session.clear()
    return jsonify({"ok": True})

@app.route('/api/login', methods=['GET'])
def start_login():
    r = requests.post(TOKEN_URL, headers={"Authorization": basic(SWITCH_CLIENT_ID, SWITCH_CLIENT_SECRET)}, 
                      data={"grant_type": "client_credentials"})
    ct = r.json()["access_token"]
    
    r = requests.post(DEVICE_AUTH_URL, headers={"Authorization": f"bearer {ct}"})
    dev = r.json()
    
    return jsonify({"url": dev['verification_uri_complete'], "code": dev['device_code']})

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

# --- Helper to get Epic Session ---
def get_epic_session():
    sid = session.get('user_sid')
    if not sid: return None, None
    
    conn = sqlite3.connect(get_db_path())
    c = conn.cursor()
    c.execute("SELECT device_auth FROM users WHERE session_id=?", (sid,))
    row = c.fetchone()
    conn.close()
    
    if not row: return None, None
    auth = json.loads(row[0])
    
    r = requests.post(TOKEN_URL, headers={
        "Authorization": basic(ANDROID_CLIENT_ID, ANDROID_CLIENT_SECRET),
        "Content-Type": "application/x-www-form-urlencoded"
    }, data={"grant_type": "device_auth", **auth})
    
    if "access_token" not in r.json():
        return None, None
        
    session_epic = requests.Session()
    session_epic.headers.update({"Authorization": f"bearer {r.json()['access_token']}"})
    return session_epic, auth["account_id"]

@app.route('/api/stats', methods=['POST'])
def stats():
    session_epic, account_id = get_epic_session()
    if not session_epic: return jsonify({"error": "Not logged in"}), 401

    data = request.get_json()
    level = str(data.get('level', ''))
    crowns = str(data.get('crowns', ''))

    if not level and not crowns:
        return jsonify({"error": "Missing level or crowns"}), 400

    for attempt in range(50):
        try:
            r = session_epic.get(f"{PARTY_BASE}/user/{account_id}")
            party_data = r.json().get("current", [])
            if not party_data: return jsonify({"error": "Not in a party."}), 400
                
            party = party_data[0]
            me = next(m for m in party["members"] if m["account_id"] == account_id)
            meta = me["meta"]

            if level:
                bp_info = json.loads(meta.get("Default:BattlePassInfo_j", '{"BattlePassInfo":{"bHasPurchasedPass":false,"passLevel":1}}'))
                bp_info["BattlePassInfo"]["passLevel"] = int(level)
                meta["Default:BattlePassInfo_j"] = json.dumps(bp_info)

            if crowns:
                loadout_meta = json.loads(meta.get("Default:LoadoutMeta_j", '{"LoadoutMeta":{"stats":[]}}'))
                stats_list = loadout_meta["LoadoutMeta"].get("stats", [])
                stats_list = [s for s in stats_list if not s.startswith("TotalVictoryCrowns:")]
                stats_list.append(f"TotalVictoryCrowns:{crowns}")
                loadout_meta["LoadoutMeta"]["stats"] = stats_list
                meta["Default:LoadoutMeta_j"] = json.dumps(loadout_meta)

            # Trigger crown emote only if crowns were set
            if crowns:
                meta["Default:FrontendEmote_j"] = json.dumps({"FrontendEmote": {"emoteItemDef": "EID_VictoryCrowns", "emoteItemDefs": [], "emoteVariants": []}})
                loadout = json.loads(meta.get("Default:MpLoadout1_j", '{"MpLoadout1":{"s":{}}}'))
                loadout["MpLoadout1"]["s"]["e0"] = {"i": "EID_VictoryCrowns", "v": []}
                meta["Default:MpLoadout1_j"] = json.dumps(loadout)

            update = {
                "Default:BattlePassInfo_j": meta["Default:BattlePassInfo_j"],
                "Default:LoadoutMeta_j": meta["Default:LoadoutMeta_j"]
            }
            if crowns:
                update["Default:FrontendEmote_j"] = meta["Default:FrontendEmote_j"]
                update["Default:MpLoadout1_j"] = meta["Default:MpLoadout1_j"]
            
            rev = int(me.get("revision", 0))

            r = session_epic.patch(f"{PARTY_BASE}/parties/{party['id']}/members/{account_id}/meta",
                json={"revision": rev, "update": update})

            if r.status_code == 204: return jsonify({"ok": True})
            elif r.status_code == 409: continue
            else: return jsonify({"error": "Epic API rejected."}), 500
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    return jsonify({"error": "Failed after 50 attempts"}), 500

@app.route('/equip', methods=['POST'])
def equip():
    session_epic, account_id = get_epic_session()
    if not session_epic: return jsonify({"error": "Not logged in"}), 401
    
    data = request.get_json()
    slot = data.get('slot')
    raw_id = data.get('id')
    styles = data.get('styles', [])
    
    if not slot or not raw_id: return jsonify({"error": "Missing slot or id"}), 400
    item_id = raw_id.split(':')[-1].split('/')[-1].split('.')[0]

    for attempt in range(50):
        try:
            r = session_epic.get(f"{PARTY_BASE}/user/{account_id}")
            party_data = r.json().get("current", [])
            if not party_data: return jsonify({"error": "Not in a party."}), 400
                
            party = party_data[0]
            me = next(m for m in party["members"] if m["account_id"] == account_id)

            update = {}

            if slot == "outfit":
                # 1) Base outfit – use AthenaCosmeticLoadout_j
                base_loadout = json.loads(me["meta"].get(
                    "Default:AthenaCosmeticLoadout_j",
                    '{"AthenaCosmeticLoadout":{}}'
                ))
                base_loadout["AthenaCosmeticLoadout"]["characterDef"] = item_id
                update["Default:AthenaCosmeticLoadout_j"] = json.dumps(base_loadout)

                # 2) Variants – only if styles were selected
                if styles:
                    variant_list = []
                    for s in styles:
                        if isinstance(s, dict) and "channel" in s and "tag" in s:
                            variant_list.append({
                                "channel": str(s["channel"]),
                                "tag": str(s["tag"])   # force string
                            })
                    if variant_list:
                        update["Default:AthenaCosmeticLoadoutVariants_j"] = json.dumps({
                            "AthenaCosmeticLoadoutVariants": {
                                "vL": variant_list
                            }
                        })

            elif slot == "pickaxe":
                loadout = json.loads(me["meta"].get(
                    "Default:MpLoadout1_j",
                    '{"MpLoadout1":{"s":{}}}'
                ))
                loadout["MpLoadout1"]["s"]["ap"] = {"i": item_id, "v": []}
                update["Default:MpLoadout1_j"] = json.dumps(loadout)

            elif slot == "emote":
                loadout = json.loads(me["meta"].get(
                    "Default:MpLoadout1_j",
                    '{"MpLoadout1":{"s":{}}}'
                ))
                loadout["MpLoadout1"]["s"]["e0"] = {"i": item_id, "v": []}
                update["Default:MpLoadout1_j"] = json.dumps(loadout)

                # Frontend emote (plays in lobby)
                emote_meta = json.loads(me["meta"].get(
                    "Default:FrontendEmote_j",
                    '{"FrontendEmote":{}}'
                ))
                emote_meta["FrontendEmote"] = {
                    "emoteItemDef": item_id,
                    "emoteItemDefs": [],
                    "emoteVariants": []
                }
                update["Default:FrontendEmote_j"] = json.dumps(emote_meta)

            rev = int(me.get("revision", 0))

            r = session_epic.patch(
                f"{PARTY_BASE}/parties/{party['id']}/members/{account_id}/meta",
                json={"revision": rev, "update": update}
            )

            if r.status_code == 204:
                return jsonify({"ok": True})
            elif r.status_code == 409:
                continue
            else:
                return jsonify({"error": "Epic API rejected."}), 500

        except Exception as e:
            return jsonify({"error": str(e)}), 500

    return jsonify({"error": "Failed after 50 attempts"}), 500

# --- NEW: Party Meta / Misc Party Controls ---
@app.route('/api/party', methods=['POST'])
def party_meta():
    session_epic, account_id = get_epic_session()
    if not session_epic: return jsonify({"error": "Not logged in"}), 401

    data = request.get_json()
    action = data.get('action')   # 'privacy', 'hide_members', 'custom_key'

    if not action:
        return jsonify({"error": "Missing action"}), 400

    for attempt in range(50):
        try:
            r = session_epic.get(f"{PARTY_BASE}/user/{account_id}")
            party_data = r.json().get("current", [])
            if not party_data: return jsonify({"error": "Not in a party."}), 400

            party = party_data[0]
            me = next(m for m in party["members"] if m["account_id"] == account_id)
            update = {}

            if action == 'privacy':
                # Set party privacy (Public, Friends, Private)
                privacy_val = data.get('value', 'Public')
                privacy_settings = {
                    "PrivacySettings": {
                        "partyType": privacy_val,
                        "partyInviteRestriction": "AnyMember",
                        "bOnlyLeaderFriendsCanJoin": False
                    }
                }
                update["Default:PrivacySettings_j"] = json.dumps(privacy_settings)

            elif action == 'hide_members':
                # Hide all members except yourself (squad assignments)
                hide = data.get('hide', True)
                # Get current squad assignments if any
                squad_meta = json.loads(me["meta"].get(
                    "Default:SquadAssignments_j",
                    '{"SquadAssignments":[]}'
                ))
                # Build a list that hides every other member
                assignments = []
                for member in party["members"]:
                    if member["account_id"] != account_id:
                        assignments.append({
                            "memberId": member["account_id"],
                            "position": 0,
                            "hidden": hide
                        })
                squad_meta["SquadAssignments"] = assignments
                update["Default:SquadAssignments_j"] = json.dumps(squad_meta)

            elif action == 'custom_key':
                # Set a custom matchmaking key for private lobbies
                key = data.get('key', '')
                update["Default:CustomMatchKey_s"] = key

            else:
                return jsonify({"error": "Unknown action"}), 400

            rev = int(me.get("revision", 0))

            r = session_epic.patch(
                f"{PARTY_BASE}/parties/{party['id']}/members/{account_id}/meta",
                json={"revision": rev, "update": update}
            )

            if r.status_code == 204:
                return jsonify({"ok": True})
            elif r.status_code == 409:
                continue
            else:
                return jsonify({"error": "Epic API rejected."}), 500

        except Exception as e:
            return jsonify({"error": str(e)}), 500

    return jsonify({"error": "Failed after 50 attempts"}), 500

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)