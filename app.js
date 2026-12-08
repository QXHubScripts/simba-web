// Point to your hosted Render URL when deployed
const API_URL = ''; // Empty means it uses the same domain

let fullCatalog = [];
let currentCategory = 'outfit';
let selectedItem = null;

async function loadCatalog() {
    document.getElementById('loading').classList.remove('hidden');
    try {
        const res = await fetch('https://fortnite-api.com/v2/cosmetics/br');
        const json = await res.json();
        fullCatalog = json.data.filter(item => ['outfit', 'emote', 'pickaxe'].includes(item.type.value))
            .map(item => ({
                id: item.id, name: item.name, type: item.type.value,
                rarity: item.rarity ? item.rarity.value : 'common',
                img: item.images.icon || item.images.smallIcon
            }));
        renderGrid();
    } catch (err) {
        console.error(err);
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

function setCategory(cat, btnElement) {
    currentCategory = cat;
    // Update active state for both desktop and mobile navs
    document.querySelectorAll('.sidebar-icon').forEach(el => el.classList.remove('active'));
    
    // Find all buttons for this category and set them active
    document.querySelectorAll(`.sidebar-icon`).forEach(btn => {
        if(btn.innerText.toLowerCase().includes(cat === 'outfit' ? 'skins' : cat === 'emote' ? 'emotes' : 'axes')) {
            btn.classList.add('active');
        }
    });
    
    clearSelection();
    renderGrid();
}

function selectItem(item) {
    selectedItem = item;
    renderGrid();
    
    document.getElementById('previewImg').src = item.img;
    document.getElementById('previewImg').style.display = 'block';
    document.getElementById('previewName').innerText = item.name;
    document.getElementById('previewType').innerText = item.type.toUpperCase();
    
    const rarity = document.getElementById('previewRarity');
    rarity.innerText = item.rarity;
    rarity.className = `text-sm font-bold uppercase tracking-widest mb-2 rarity-${item.rarity}`;
    
    const glow = document.getElementById('previewGlow');
    glow.className = `absolute w-64 h-64 rounded-full filter blur-[80px] opacity-30 bg-blue-500`;
    if(item.rarity === 'legendary') glow.classList.replace('bg-blue-500', 'bg-[#ff9e36]');
    if(item.rarity === 'epic') glow.classList.replace('bg-blue-500', 'bg-[#c45eff]');
    if(item.rarity === 'rare') glow.classList.replace('bg-blue-500', 'bg-[#4fa3ff]');
    if(item.rarity === 'uncommon') glow.classList.replace('bg-blue-500', 'bg-[#56d34f]');
    if(item.rarity === 'marvel' || item.rarity === 'dc') glow.classList.replace('bg-blue-500', 'bg-[#e53935]');

    const panel = document.getElementById('previewPanel');
    // Slide up on mobile, slide left on desktop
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
            body: JSON.stringify({ slot: selectedItem.type, id: selectedItem.id })
        });
        const data = await response.json();

        if (data.ok) {
            btn.innerHTML = '<i class="fa-solid fa-check"></i> EQUIPPED!';
            btn.classList.replace('bg-blue-600', 'bg-green-600');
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

loadCatalog();