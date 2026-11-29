/* Dreypella Ride - Vendor Marketplace Fulfilments */
const auth = firebase.auth();
const db = firebase.firestore();
let currentVendorId = null;
let unsubscribeOrders = null;
let currentFulfilment = null;
let allFulfilments = [];

const ordersContainer = document.getElementById("vendorOrders");
const orderMessage = document.getElementById("orderMessage");
const orderModal = document.getElementById("orderModal");
const closeModalButton = document.getElementById("closeModal");
const refreshButton = document.getElementById("refreshOrders");
const filterSelect = document.getElementById("orderFilter");
const modalReference = document.getElementById("modalOrderReference");
const modalCustomerName = document.getElementById("modalCustomerName");
const modalCustomerPhone = document.getElementById("modalCustomerPhone");
const modalDeliveryAddress = document.getElementById("modalDeliveryAddress");
const modalProducts = document.getElementById("modalProducts");
const modalCustomerTotal = document.getElementById("modalCustomerTotal");
const modalPlatformFee = document.getElementById("modalPlatformFee");
const modalVendorEarnings = document.getElementById("modalVendorEarnings");
const modalStatus = document.getElementById("modalStatus");
const modalUpdateButton = document.getElementById("updateOrderStatus");

auth.onAuthStateChanged(async user => {
    if (!user) { window.location.href = "login.html"; return; }
    currentVendorId = user.uid;
    try {
        const vendorDoc = await db.collection("vendors").doc(user.uid).get();
        if (!vendorDoc.exists || String(vendorDoc.data()?.status || "").toUpperCase() !== "APPROVED") {
            showMessage("An approved vendor account is required to view Marketplace fulfilments.");
            ordersContainer.innerHTML = `<div class="empty-state">Your vendor account is not approved yet.</div>`;
            return;
        }
        startVendorOrders();
    } catch (error) {
        console.error("Vendor order startup failed:", error);
        showMessage(error.message || "Unable to load your Marketplace orders.");
    }
});

function startVendorOrders() {
    if (unsubscribeOrders) unsubscribeOrders();
    ordersContainer.innerHTML = `<div class="loading-state"><p>Loading Marketplace fulfilments...</p></div>`;
    unsubscribeOrders = db.collectionGroup("vendorFulfilments")
        .where("vendorId", "==", currentVendorId)
        .onSnapshot(snapshot => {
            allFulfilments = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            allFulfilments.sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
            renderOrders();
        }, error => {
            console.error("Vendor fulfilments listener failed:", error);
            showMessage(error.message || "Unable to load your Marketplace orders.");
            ordersContainer.innerHTML = `<div class="empty-state">Unable to load your orders.</div>`;
        });
}

function renderOrders() {
    const filter = filterSelect.value;
    const filtered = allFulfilments.filter(item => filter === "ALL" || statusMatchesFilter(item.status, filter));
    updateSummary(allFulfilments);
    ordersContainer.innerHTML = "";
    if (!filtered.length) {
        ordersContainer.innerHTML = `<div class="empty-state"><strong>No orders found</strong><p>New customer orders will appear here.</p></div>`;
        return;
    }
    filtered.forEach(item => ordersContainer.appendChild(createOrderCard(item)));
}

function statusMatchesFilter(status, filter) {
    const value = String(status || "").toUpperCase();
    if (filter === "PENDING") return value === "PENDING_CONFIRMATION";
    if (filter === "ACCEPTED" || filter === "PREPARING" || filter === "READY_FOR_PICKUP") return value === "READY";
    if (filter === "COMPLETED") return value === "DELIVERED";
    if (filter === "CANCELLED") return ["CANCELLED", "UNAVAILABLE"].includes(value);
    return value === filter;
}

function updateSummary(items) {
    document.getElementById("totalOrders").textContent = items.length;
    document.getElementById("pendingOrders").textContent = items.filter(x => x.status === "PENDING_CONFIRMATION").length;
    document.getElementById("preparingOrders").textContent = items.filter(x => x.status === "READY").length;
    document.getElementById("completedOrders").textContent = items.filter(x => x.status === "DELIVERED").length;
}

function createOrderCard(item) {
    const card = document.createElement("article");
    card.className = "order-item";
    const subtotal = Number(item.subtotal || 0);
    const platformFee = Number(item.platformFee || 0);
    const status = String(item.status || "PENDING_CONFIRMATION").toUpperCase();
    const actions = status === "PENDING_CONFIRMATION"
        ? `<button type="button" class="view-order ready-action">CONFIRM READY</button><button type="button" class="view-order unavailable-action">CANNOT FULFIL</button>`
        : "";
    card.innerHTML = `
        <div class="order-top">
            <div><div class="order-reference">${escapeHTML(item.orderReference || item.orderId || item.id)}</div><div class="order-date">${formatDate(item.createdAt)}</div></div>
            <span class="order-status status-${status.toLowerCase()}">${escapeHTML(status.replace(/_/g, " "))}</span>
        </div>
        <div class="order-body">
            <div class="order-info"><span>Customer</span><strong>${escapeHTML(item.customerName || "Marketplace customer")}</strong></div>
            <div class="order-info"><span>Items</span><strong>${getItemCount(item)}</strong></div>
            <div class="order-info"><span>Your product earnings</span><strong>₦${formatMoney(subtotal)}</strong></div>
        </div>
        <div class="order-actions"><button type="button" class="view-order details-action">VIEW ORDER</button>${actions}</div>
    `;
    card.querySelector(".details-action").addEventListener("click", () => openOrderDetails(item));
    const readyButton = card.querySelector(".ready-action");
    if (readyButton) readyButton.addEventListener("click", () => updateReadiness(item, "READY", readyButton));
    const unavailableButton = card.querySelector(".unavailable-action");
    if (unavailableButton) unavailableButton.addEventListener("click", () => {
        if (window.confirm("Confirm that your store cannot fulfil this order? Dreypella will review the order and restore reserved stock.")) updateReadiness(item, "UNAVAILABLE", unavailableButton);
    });
    return card;
}

function openOrderDetails(item) {
    currentFulfilment = item;
    const subtotal = Number(item.subtotal || 0);
    const platformFee = Number(item.platformFee || 0);
    modalReference.textContent = item.orderReference || item.orderId || item.id;
    modalCustomerName.textContent = item.customerName || "Marketplace customer";
    modalCustomerPhone.textContent = "Customer contact is coordinated through Dreypella";
    modalDeliveryAddress.textContent = "Delivery details are managed by Dreypella after all vendors confirm readiness.";
    modalProducts.innerHTML = (Array.isArray(item.items) ? item.items : []).map(product => {
        const quantity = Number(product.quantity || 1);
        const price = Number(product.vendorPrice || 0);
        return `<div class="modal-product"><div><strong>${escapeHTML(product.name || "Product")}</strong><span>Qty: ${quantity}</span></div><strong>₦${formatMoney(price * quantity)}</strong></div>`;
    }).join("") || `<p>No product lines were found.</p>`;
    modalCustomerTotal.textContent = "₦" + formatMoney(subtotal + platformFee);
    modalPlatformFee.textContent = "₦" + formatMoney(platformFee);
    modalVendorEarnings.textContent = "₦" + formatMoney(subtotal);
    modalStatus.value = item.status || "PENDING_CONFIRMATION";
    modalStatus.disabled = true;
    modalUpdateButton.style.display = item.status === "PENDING_CONFIRMATION" ? "block" : "none";
    modalUpdateButton.textContent = "CONFIRM READY";
    orderModal.classList.remove("hidden");
}

async function updateReadiness(item, readiness, button) {
    if (!item.orderId) { showMessage("The Marketplace order reference is missing."); return; }
    button.disabled = true;
    const original = button.textContent;
    button.textContent = "SAVING...";
    try {
        const callable = firebase.functions().httpsCallable("updateMarketplaceVendorReadiness");
        await callable({ orderId: item.orderId, readiness });
        showMessage(readiness === "READY" ? "Your store has confirmed the items are ready." : "You marked this order as unavailable. Dreypella will review it.", true);
        if (currentFulfilment && currentFulfilment.orderId === item.orderId) closeOrderModal();
    } catch (error) {
        console.error("Vendor readiness update failed:", error);
        showMessage(error.message || "Unable to update this order.");
        button.disabled = false;
        button.textContent = original;
    }
}

modalUpdateButton.addEventListener("click", () => {
    if (currentFulfilment) updateReadiness(currentFulfilment, "READY", modalUpdateButton);
});

function closeOrderModal() { orderModal.classList.add("hidden"); currentFulfilment = null; }
closeModalButton.addEventListener("click", closeOrderModal);
orderModal.querySelector(".modal-overlay").addEventListener("click", closeOrderModal);
refreshButton.addEventListener("click", startVendorOrders);
filterSelect.addEventListener("change", renderOrders);

function getItemCount(item) {
    return (Array.isArray(item.items) ? item.items : []).reduce((sum, product) => sum + Number(product.quantity || 0), 0);
}
function formatMoney(value) { return Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
function getMillis(value) { return value && typeof value.toMillis === "function" ? value.toMillis() : (value ? new Date(value).getTime() : 0); }
function formatDate(value) { const millis = getMillis(value); return Number.isFinite(millis) && millis > 0 ? new Date(millis).toLocaleString("en-NG") : "Date unavailable"; }
function escapeHTML(value) { return String(value ?? "").replace(/[&<>"\x27]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "\x27": "&#39;" }[character])); }
function showMessage(text, success = false) {
    orderMessage.textContent = text;
    orderMessage.className = "order-message show";
    orderMessage.style.background = success ? "#E8F7EE" : "#FFF3F3";
    orderMessage.style.color = success ? "#16803C" : "#E31B23";
    setTimeout(() => { orderMessage.className = "order-message"; }, 5000);
}

window.addEventListener("beforeunload", () => { if (unsubscribeOrders) unsubscribeOrders(); });
