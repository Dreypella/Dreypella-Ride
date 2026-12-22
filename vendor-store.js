"use strict";
(function () {
  const params = new URLSearchParams(window.location.search);
  const vendorId = String(params.get("vendorId") || "").trim();
  const nameEl = document.getElementById("storeName");
  const descriptionEl = document.getElementById("storeDescription");
  const logoEl = document.getElementById("storeLogo");
  const categoryEl = document.getElementById("storeCategory");
  const messageEl = document.getElementById("storeMessage");
  const productsEl = document.getElementById("storeProducts");
  const money = value => "₦" + Number(value || 0).toLocaleString("en-NG");
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  if (!vendorId || vendorId.includes("/")) {
    nameEl.textContent = "Store not found";
    messageEl.textContent = "This store link is invalid. Browse all available stores on Dreypella Marketplace.";
    return;
  }
  if (typeof firebase === "undefined" || !firebase.apps.length) {
    nameEl.textContent = "Store temporarily unavailable";
    messageEl.textContent = "Please refresh this page in a moment.";
    return;
  }
  const db = firebase.firestore();
  db.collection("publicStores").doc(vendorId).get().then(async snapshot => {
    if (!snapshot.exists || snapshot.data().active !== true) {
      nameEl.textContent = "Store unavailable";
      messageEl.textContent = "This vendor store is not currently available. You can still discover other vendors on Dreypella Marketplace.";
      return;
    }
    const store = snapshot.data();
    const storeName = String(store.storeName || store.businessName || "Dreypella Store");
    document.title = storeName + " | Dreypella Marketplace";
    nameEl.textContent = storeName;
    descriptionEl.textContent = String(store.description || "Shop approved products from this Dreypella vendor.");
    categoryEl.textContent = String(store.category || "Marketplace Vendor");
    if (store.logoUrl) {
      const image = document.createElement("img");
      image.src = store.logoUrl;
      image.alt = storeName + " logo";
      logoEl.replaceChildren(image);
    } else {
      logoEl.textContent = storeName.slice(0, 1).toUpperCase();
    }
    const products = await db.collection("products").where("vendorId", "==", vendorId).where("status", "==", "APPROVED").limit(60).get();
    productsEl.replaceChildren();
    if (products.empty) {
      messageEl.textContent = "This store has no approved products available right now.";
      return;
    }
    messageEl.textContent = "";
    products.forEach(doc => {
      const product = doc.data();
      const card = document.createElement("article");
      card.className = "product-card";
      const imageUrl = String(product.imageUrl || product.imageStorageUrl || "");
      const image = imageUrl ? '<img loading="lazy" src="' + escapeHTML(imageUrl) + '" alt="' + escapeHTML(product.name || "Product") + '">' : '<div class="product-placeholder">Product image</div>';
      card.innerHTML = image + '<div class="product-body"><h3>' + escapeHTML(product.name || "Product") + '</h3><p>' + escapeHTML(product.description || "") + '</p><div class="product-price">' + money(product.customerPrice ?? product.price) + '</div><button type="button" class="store-add-cart">ADD TO CART</button></div>';
      card.querySelector(".store-add-cart").addEventListener("click", () => addStoreProductToCart(doc.id, product, vendorId, storeName));
      productsEl.appendChild(card);
    });
  }).catch(error => {
    console.error("Public vendor store error:", error);
    nameEl.textContent = "Store temporarily unavailable";
    messageEl.textContent = "We could not load this store. Please try again later or browse the full Marketplace.";
  });
})();

function addStoreProductToCart(productId, product, vendorId, vendorName) {
  const button = document.querySelector(".store-add-cart");
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem("dreypellaCart") || "[]"); } catch (error) { cart = []; }
  const otherVendorItems = cart.filter(item => item.vendorId && item.vendorId !== vendorId);
  if (otherVendorItems.length) {
    const replace = window.confirm("Dreypella checkout currently processes one vendor per order. Clear your existing cart and shop this store instead?");
    if (!replace) return;
    cart = [];
  }
  const existing = cart.find(item => item.productId === productId);
  if (existing) existing.quantity = Math.min(20, Number(existing.quantity || 1) + 1);
  else {
    const vendorPrice = Number(product.vendorPrice ?? product.price ?? 0);
    const platformFee = Number(product.platformFee ?? Math.round(vendorPrice * 0.05 * 100) / 100);
    cart.push({
      productId,
      name: String(product.name || "Marketplace Product"),
      vendorId,
      vendorName,
      vendorPrice,
      platformFee,
      customerPrice: Number(product.customerPrice ?? vendorPrice + platformFee),
      quantity: 1,
      imageUrl: String(product.imageUrl || ""),
      imageStoragePath: String(product.imageStoragePath || "")
    });
  }
  localStorage.setItem("dreypellaCart", JSON.stringify(cart));
  const message = document.getElementById("storeMessage");
  if (message) message.textContent = "Added to cart. Continue to Marketplace checkout when you are ready.";
  const link = document.querySelector(".section-heading a");
  if (link) link.textContent = "View cart & checkout (" + cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0) + ") →";
}
