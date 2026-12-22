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
      card.innerHTML = image + '<div class="product-body"><h3>' + escapeHTML(product.name || "Product") + '</h3><p>' + escapeHTML(product.description || "") + '</p><div class="product-price">' + money(product.customerPrice ?? product.price) + '</div></div>';
      productsEl.appendChild(card);
    });
  }).catch(error => {
    console.error("Public vendor store error:", error);
    nameEl.textContent = "Store temporarily unavailable";
    messageEl.textContent = "We could not load this store. Please try again later or browse the full Marketplace.";
  });
})();