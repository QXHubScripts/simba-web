const API_URL = ''; 

let fullCatalog = [];
let currentCategory = 'outfit';
let selectedItem = null;
let selectedStyles = []; 
let pollInterval = null;

document.addEventListener('DOMContentLoaded', async () => {
    loadCatalog();
    checkLoginStatus();
});

// --- UI Navigation ---
function hideAllViews() {
    document.getElementById('gridView').classList.add('hidden');
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('loginView').classList.remove('flex');
    document.getElementById('statsView').classList.add('hidden');
    document.getElementById('statsView').classList.remove('flex');
    document.getElementById('headerSearch').classList.add('hidden');
    clearSelection();
}

function showLoginTab(btnElement) {
    hideAllViews();
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('loginView').classList.add('flex');
    
    document.querySelectorAll('.sidebar-icon').forEach(el => el.classList.remove('active'));
    btnElement.classList.add('active');
}

function showStatsTab(btnElement) {
    hideAllViews();
    document.getElementById('statsView').classList.remove('hidden');
    document.getElementById('statsView').classList.add('flex');
    
    document.querySelectorAll('.sidebar-icon').forEach(el => el.classList.remove('active'));
    btnElement.classList.add('active');
}

function setCategory(cat, btnElement) {
    hideAllViews();
    document.getElementById('gridView').classList.remove('hidden');
    document.getElementById('headerSearch').classList.remove('hidden');

    currentCategory = cat;
    document.querySelectorAll('.sidebar-icon').forEach(el => el.classList.remove('active'));
    btnElement.classList.add('active');
    renderGrid();
}

// --- Auth Status & Logout ---
async function checkLoginStatus() {
    try {
        const res = await fetch(`${API_URL}/api/status`);
        const data = await res.json();
        if (data.logged_in) {
            document.getElementById('loginPrompt').classList.add('hidden');
            document.getElementById('logoutPrompt').classList.remove('hidden');
        } else {
            document.getElementById('loginPrompt').classList.remove('hidden');
            document.getElementById('logoutPrompt').classList.add('hidden');
        }
    } catch (err) { console.error(err); }
}

async function logout() {
    if (!confirm("Are you sure? This will delete your saved session from our database.")) return;
    try {
        await fetch(`${API_URL}/api/logout`, { method: 'POST' });
        checkLoginStatus();
    } catch (err) { console.error(err); }
}

async function startLogin() {
    const loginBtn = document.getElementById('epicLoginBtn');
    const originalText = loginBtn.innerHTML;
    loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading...';
    loginBtn.disabled = true;
    
    try {
        const res = await fetch(`${API_URL}/api/login`);
        const data = await res.json();
        
        window.open(data.url, '_blank');
        loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Waiting...';
        
        pollInterval = setInterval(async () => {
            const pollRes = await fetch(`${API_URL}/api/poll`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ code: data.code })
            });
            const pollData = await pollRes.json();
            
            if (pollData.status === 'success') {
                clearInterval(pollInterval);
                loginBtn.innerHTML = '<i class="fa-solid fa-check"></i> Connected!';
                loginBtn.classList.replace('bg-blue-600', 'bg-green-600');
                setTimeout(() => { checkLoginStatus(); }, 1500);
            } else if (pollData.status === 'error') {
                clearInterval(pollInterval);
                loginBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> Failed';
                loginBtn.classList.replace('bg-blue-600', 'bg-red-600');
                setTimeout(() => { 
                    loginBtn.innerHTML = originalText; 
                    loginBtn.classList.replace('bg-red-600', 'bg-blue-600'); 
                    loginBtn.disabled = false;
                }, 3000);
            }
        }, 3000); 
        
    } catch (err) {
        console.error(err);
        loginBtn.innerHTML = 'Error';
        loginBtn.disabled = false;
    }
}

// --- Stats Logic ---
async function applyStats() {
    const level = document.getElementById('inputLevel').value;
    const crowns = document.getElementById('inputCrowns').value;
    
    if (!level && !crowns) return alert("Enter level or crowns!");
    
    const btn = document.getElementById('applyStatsBtn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> APPLYING...';
    btn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/api/stats`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ level: level, crowns: crowns })
        });
        const data = await response.json();

        if (data.ok) {
            btn.innerHTML = '<i class="fa-solid fa-check"></i> APPLIED!';
            btn.classList.replace('bg-yellow-500', 'bg-green-500');
        } else if (data.error === 'Not logged in') {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> LOG IN FIRST';
            btn.classList.replace('bg-yellow-500', 'bg-red-500');
        } else {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> FAILED';
            btn.classList.replace('bg-yellow-500', 'bg-red-500');
        }
    } catch (err) {
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i> OFFLINE';
        btn.classList.replace('bg-yellow-500', 'bg-red-500');
    }

    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.className = "w-full bg-yellow-500 hover:bg-yellow-400 text-black font-extrabold py-4 rounded-xl shadow-[0_0_20px_rgba(234,179,8,0.3)] transition-all flex items-center justify-center gap-2 text-lg mt-2";
        btn.disabled = false;
    }, 2500);
}

// --- Catalog & Equip Logic ---
async function loadCatalog() {
    document.getElementById('loading').classList.remove('hidden');
    try {
        const res = await fetch('https://fortnite-api.com/v2/cosmetics/br');
        const json = await res.json();
        fullCatalog = json.data.filter(item => ['outfit', 'emote', 'pickaxe'].includes(item.type.value))
            .map(item => ({
                id: item.id, name: item.name, type: item.type.value,
                rarity: item.rarity ? item.rarity.value : 'common',
                img: item.images.icon || item.images.smallIcon,
                variants: item.variants || null 
            }));
        renderGrid();
    } catch (err) { console.error(err); } finally { document.getElementById('loading').classList.add('hidden'); }
}

function renderGrid() {
    const grid = document.getElementById('itemGrid');
    const search = document.getElementById('searchInput').value.toLowerCase();
    grid.innerHTML = '';
    const filtered = fullCatalog.filter(item => item.type === currentCategory && item.name.toLowerCase().includes(search));
    const fragment = document.createDocumentFragment();
    
    filtered.forEach(item => {
        const div = document.createElement('div');
        const isSelected = selectedItem && selectedItem.id === item.id;
        div.className = `item-card bg-[#1e2126] border border-[#2a2d35] rounded-xl p-3 cursor-pointer flex flex-col items-center justify-center relative ${isSelected ? 'selected' : ''}`;
        div.onclick = () => selectItem(item);
        div.innerHTML = `<img src="${item.img}" class="w-full aspect-square object-contain drop-shadow-md mb-2" loading="lazy"><p class="font-bold text-[11px] text-center w-full truncate text-gray-300">${item.name}</p>`;
        fragment.appendChild(div);
    });
    grid.appendChild(fragment);
}

function selectItem(item) {
    selectedItem = item;
    selectedStyles = []; 
    renderGrid();
    
    document.getElementById('previewImg').src = item.img;
    document.getElementById('previewImg').style.display = 'block';
    document.getElementById('previewName').innerText = item.name;
    document.getElementById('previewType').innerText = item.type.toUpperCase();
    
    const rarity = document.getElementById('previewRarity');
    rarity.innerText = item.rarity;
    rarity.className = `text-xs font-bold uppercase tracking-widest mb-1 rarity-${item.rarity}`;
    
    const glow = document.getElementById('previewGlow');
    glow.className = `absolute w-48 h-48 rounded-full filter blur-[80px] opacity-30 bg-blue-500`;
    if(item.rarity === 'legendary') glow.classList.replace('bg-blue-500', 'bg-[#ff9e36]');
    if(item.rarity === 'epic') glow.classList.replace('bg-blue-500', 'bg-[#c45eff]');
    if(item.rarity === 'rare') glow.classList.replace('bg-blue-500', 'bg-[#4fa3ff]');
    if(item.rarity === 'uncommon') glow.classList.replace('bg-blue-500', 'bg-[#56d34f]');
    if(item.rarity === 'marvel' || item.rarity === 'dc') glow.classList.replace('bg-blue-500', 'bg-[#e53935]');

    const stylesContainer = document.getElementById('stylesContainer');
    const styleOptions = document.getElementById('styleOptions');
    styleOptions.innerHTML = '';
    
    if (item.variants && item.variants.length > 0) {
        stylesContainer.classList.remove('hidden');
        const primaryVariant = item.variants[0]; 
        
        primaryVariant.options.forEach((opt, index) => {
            const btn = document.createElement('div');
            btn.className = `style-btn bg-[#0f1115] rounded-lg p-1 cursor-pointer flex flex-col items-center ${index === 0 ? 'selected' : ''}`;
            btn.title = opt.name;
            btn.innerHTML = `<img src="${opt.image}" class="w-full aspect-square object-contain rounded-md mb-1">`;
            btn.onclick = () => {
                document.querySelectorAll('.style-btn').forEach(el => el.classList.remove('selected'));
                btn.classList.add('selected');
                selectedStyles = [opt.tag];
                if (opt.image) document.getElementById('previewImg').src = opt.image;
            };
            styleOptions.appendChild(btn);
        });
        selectedStyles = [primaryVariant.options[0].tag];
    } else {
        stylesContainer.classList.add('hidden');
        selectedStyles = ["0"]; 
    }

    const panel = document.getElementById('previewPanel');
    panel.classList.remove('translate-y-full', 'md:translate-x-full');
}

function clearSelection() {
    selectedItem = null;
    renderGrid();
    const panel = document.getElementById('previewPanel');
    panel.classList.add('translate-y-full', 'md:translate-x-full');
}

async function equipItem() {
    if (!selectedItem) return;
    const btn = document.getElementById('equipBtn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> EQUIPPING...';
    btn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/equip`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slot: selectedItem.type, id: selectedItem.id, styles: selectedStyles })
        });
        const data = await response.json();

        if (data.ok) {
            btn.innerHTML = '<i class="fa-solid fa-check"></i> EQUIPPED!';
            btn.classList.replace('bg-blue-600', 'bg-green-600');
        } else if (data.error === 'Not logged in') {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> LOG IN FIRST';
            btn.classList.replace('bg-blue-600', 'bg-red-600');
        } else {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> FAILED';
            btn.classList.replace('bg-blue-600', 'bg-red-600');
        }
    } catch (err) {
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i> OFFLINE';
        btn.classList.replace('bg-blue-600', 'bg-red-600');
    }

    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.className = "w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2 text-lg";
        btn.disabled = false;
    }, 2000);
}