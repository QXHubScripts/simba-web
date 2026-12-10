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

// --- Toast Notifications ---
function showToast(message, type = 'error') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    
    const colors = {
        error: 'bg-red-600',
        success: 'bg-green-600',
        info: 'bg-blue-600'
    };
    
    toast.className = `${colors[type]} text-white px-5 py-3 rounded-xl shadow-2xl font-bold text-sm transform transition-all duration-300 -translate-y-4 opacity-0 flex items-center gap-2`;
    toast.innerHTML = type === 'error' ? `<i class="fa-solid fa-xmark"></i> ${message}` : `<i class="fa-solid fa-check"></i> ${message}`;
    
    container.appendChild(toast);
    
    setTimeout(() => toast.classList.remove('-translate-y-4', 'opacity-0'), 10);
    
    setTimeout(() => {
        toast.classList.add('-translate-y-4', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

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
    try {
        await fetch(`${API_URL}/api/logout`, { method: 'POST' });
        checkLoginStatus();
        showToast('Logged out successfully', 'success');
    } catch (err) { 
        showToast('Failed to logout', 'error'); 
    }
}

async function startLogin() {
    const loginBtn = document.getElementById('epicLoginBtn');
    const originalText = loginBtn.innerHTML;
    loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading...';
    loginBtn.disabled = true;
    
    try {
        const res = await fetch(`${API_URL}/api/login`);
        const data = await res.json();
        
        // Mobile-safe redirect: try window.open, fall back to location.href
        const authWindow = window.open(data.url, '_blank');
        if (!authWindow || authWindow.closed || typeof authWindow.closed === 'undefined') {
            // Popup blocked (common on mobile) — navigate directly
            window.location.href = data.url;
        }
        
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
                showToast('Account connected!', 'success');
                setTimeout(() => { checkLoginStatus(); }, 1500);
            } else if (pollData.status === 'error') {
                clearInterval(pollInterval);
                loginBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> Failed';
                loginBtn.classList.replace('bg-blue-600', 'bg-red-600');
                showToast('Login failed', 'error');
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
        showToast('Server offline', 'error');
    }
}

// --- Stats Logic ---
async function updateStats(payload, btnId, originalColor, originalText) {
    const btn = document.getElementById(btnId);
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/api/stats`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (data.ok) {
            showToast('Applied successfully!', 'success');
            btn.innerHTML = '<i class="fa-solid fa-check"></i>';
            btn.classList.replace(originalColor, 'bg-green-600');
        } else if (data.error === 'Not logged in') {
            showToast('Not logged in', 'error');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            btn.classList.replace(originalColor, 'bg-red-600');
        } else {
            showToast('Failed to apply', 'error');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            btn.classList.replace(originalColor, 'bg-red-600');
        }
    } catch (err) {
        showToast('Server offline', 'error');
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i>';
        btn.classList.replace(originalColor, 'bg-red-600');
    }

    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.className = `font-bold px-6 rounded-xl transition-all ${originalColor.replace('bg-', 'bg-').replace('-600', '-500')} ${originalColor}`;
        btn.disabled = false;
    }, 2500);
}

async function applyLevel() {
    const level = document.getElementById('inputLevel').value;
    if (!level) return showToast('Enter a level first', 'error');
    await updateStats({ level: level }, 'btnLevel', 'bg-blue-600', 'SET');
}

async function applyCrowns() {
    const crowns = document.getElementById('inputCrowns').value;
    if (!crowns) return showToast('Enter crown wins first', 'error');
    await updateStats({ crowns: crowns }, 'btnCrowns', 'bg-yellow-500', 'SET');
}

// --- NEW: Party Misc Features ---
async function setPartyPrivacy() {
    const privacy = document.getElementById('privacySelect').value;
    const btn = document.getElementById('btnPrivacy');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/api/party`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'privacy', value: privacy })
        });
        const data = await res.json();
        if (data.ok) {
            showToast(`Privacy set to ${privacy}`, 'success');
            btn.innerHTML = '<i class="fa-solid fa-check"></i>';
            btn.classList.replace('bg-purple-600', 'bg-green-600');
        } else {
            showToast(data.error || 'Failed', 'error');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            btn.classList.replace('bg-purple-600', 'bg-red-600');
        }
    } catch (e) {
        showToast('Server offline', 'error');
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i>';
        btn.classList.replace('bg-purple-600', 'bg-red-600');
    }
    setTimeout(() => {
        btn.innerHTML = orig;
        btn.className = 'w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3 rounded-xl transition-all';
        btn.disabled = false;
    }, 2500);
}

async function toggleHideMembers() {
    const btn = document.getElementById('btnHideMembers');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/api/party`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'hide_members', hide: true })
        });
        const data = await res.json();
        if (data.ok) {
            showToast('Squad members hidden!', 'success');
            btn.innerHTML = '<i class="fa-solid fa-check"></i>';
            btn.classList.replace('bg-indigo-600', 'bg-green-600');
        } else {
            showToast(data.error || 'Failed', 'error');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            btn.classList.replace('bg-indigo-600', 'bg-red-600');
        }
    } catch (e) {
        showToast('Server offline', 'error');
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i>';
        btn.classList.replace('bg-indigo-600', 'bg-red-600');
    }
    setTimeout(() => {
        btn.innerHTML = orig;
        btn.className = 'w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 rounded-xl transition-all';
        btn.disabled = false;
    }, 2500);
}

async function setCustomKey() {
    const key = document.getElementById('inputCustomKey').value.trim();
    if (!key) return showToast('Enter a key first', 'error');
    const btn = document.getElementById('btnCustomKey');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/api/party`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'custom_key', key: key })
        });
        const data = await res.json();
        if (data.ok) {
            showToast('Custom key set!', 'success');
            btn.innerHTML = '<i class="fa-solid fa-check"></i>';
            btn.classList.replace('bg-teal-600', 'bg-green-600');
        } else {
            showToast(data.error || 'Failed', 'error');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            btn.classList.replace('bg-teal-600', 'bg-red-600');
        }
    } catch (e) {
        showToast('Server offline', 'error');
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i>';
        btn.classList.replace('bg-teal-600', 'bg-red-600');
    }
    setTimeout(() => {
        btn.innerHTML = orig;
        btn.className = 'w-full bg-teal-600 hover:bg-teal-500 text-white font-bold py-3 rounded-xl transition-all';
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
                variants: item.variants || null,
                series: item.series || null
            }));
        renderGrid();
    } catch (err) { 
        showToast('Failed to load catalog', 'error');
    } finally { 
        document.getElementById('loading').classList.add('hidden'); 
    }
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
    
    // Emotes and pickaxes generally don't have selectable styles in the loadout API.
    // Only outfits with variants get style buttons. For emotes/pickaxes we send empty styles.
    if (item.type === 'outfit' && item.variants && item.variants.length > 0) {
        stylesContainer.classList.remove('hidden');
        
        // Build one button row per variant channel. Use the first option as default.
        item.variants.forEach((variant, vIndex) => {
            const channelLabel = document.createElement('div');
            channelLabel.className = 'col-span-4 text-[10px] text-gray-500 uppercase font-bold mt-1';
            channelLabel.innerText = variant.type || variant.channel;
            styleOptions.appendChild(channelLabel);
            
            variant.options.forEach((opt, oIndex) => {
                const btn = document.createElement('div');
                const isDefault = vIndex === 0 && oIndex === 0;
                btn.className = `style-btn bg-[#0f1115] rounded-lg p-1 cursor-pointer flex flex-col items-center ${isDefault ? 'selected' : ''}`;
                btn.title = opt.name;
                btn.dataset.channel = variant.channel;
                btn.dataset.tag = opt.tag;
                btn.innerHTML = `<img src="${opt.image}" class="w-full aspect-square object-contain rounded-md mb-1">`;
                btn.onclick = () => {
                    // Only one selection per channel
                    document.querySelectorAll(`.style-btn[data-channel="${variant.channel}"]`).forEach(el => el.classList.remove('selected'));
                    btn.classList.add('selected');
                    rebuildSelectedStyles();
                    if (opt.image) document.getElementById('previewImg').src = opt.image;
                };
                styleOptions.appendChild(btn);
            });
        });
        
        // Default selections: first option of each channel (as {channel, tag} objects)
        selectedStyles = item.variants.map(v => ({
            channel: v.channel,
            tag: String(v.options[0].tag)
        }));
    } else {
        stylesContainer.classList.add('hidden');
        selectedStyles = []; 
    }

    const panel = document.getElementById('previewPanel');
    panel.classList.remove('translate-y-full', 'md:translate-x-full');
}

function rebuildSelectedStyles() {
    if (!selectedItem || !selectedItem.variants) return;
    selectedStyles = selectedItem.variants.map(variant => {
        const sel = document.querySelector(`.style-btn[data-channel="${variant.channel}"].selected`);
        return {
            channel: variant.channel,
            tag: String(sel ? sel.dataset.tag : variant.options[0].tag) // force string
        };
    });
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
            body: JSON.stringify({ 
                slot: selectedItem.type, 
                id: selectedItem.id, 
                styles: selectedItem.type === 'outfit' ? selectedStyles : [] 
            })
        });
        const data = await response.json();

        if (data.ok) {
            btn.innerHTML = '<i class="fa-solid fa-check"></i> EQUIPPED!';
            btn.classList.replace('bg-blue-600', 'bg-green-600');
            showToast('Equipped successfully', 'success');
        } else if (data.error === 'Not logged in') {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> LOG IN FIRST';
            btn.classList.replace('bg-blue-600', 'bg-red-600');
            showToast('Not logged in', 'error');
        } else {
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i> FAILED';
            btn.classList.replace('bg-blue-600', 'bg-red-600');
            showToast('Failed to equip', 'error');
        }
    } catch (err) {
        btn.innerHTML = '<i class="fa-solid fa-plug-circle-xmark"></i> OFFLINE';
        btn.classList.replace('bg-blue-600', 'bg-red-600');
        showToast('Server offline', 'error');
    }

    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.className = "w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2 text-lg";
        btn.disabled = false;
    }, 2000);
}