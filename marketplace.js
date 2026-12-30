/*
    DREYPELLA RIDE
    MARKETPLACE
*/

const auth = firebase.auth();
const db = firebase.firestore();


const productGrid =
    document.getElementById("productGrid");

const productMessage =
    document.getElementById("productMessage");

const searchInput =
    document.getElementById("searchInput");

const searchButton =
    document.getElementById("searchButton");

const categoryList =
    document.getElementById("categoryList");

const sortProducts =
    document.getElementById("sortProducts");

const cartButton =
    document.getElementById("cartButton");

const cartPanel =
    document.getElementById("cartPanel");

const cartOverlay =
    document.getElementById("cartOverlay");

const closeCart =
    document.getElementById("closeCart");

const cartItems =
    document.getElementById("cartItems");

const cartCount =
    document.getElementById("cartCount");

const cartSubtotal =
    document.getElementById("cartSubtotal");

const cartPlatformFee =
    document.getElementById("cartPlatformFee");

const cartTotal =
    document.getElementById("cartTotal");

const checkoutButton =
    document.getElementById("checkoutButton");

const marketplaceShowcase = document.getElementById("marketplaceShowcase");
const marketplaceShowcaseViewport = document.getElementById("marketplaceShowcaseViewport");
const marketplaceShowcaseTrack = document.getElementById("marketplaceShowcaseTrack");
const marketplaceShowcaseIndicators = document.getElementById("marketplaceShowcaseIndicators");
const marketplaceSlidePrevious = document.getElementById("marketplaceSlidePrevious");
const marketplaceSlideNext = document.getElementById("marketplaceSlideNext");



let products = [];

let filteredProducts = [];

let cart = [];

let activeCategory = "ALL";
let marketplaceSlides = [];
let currentMarketplaceSlideIndex = 0;
let showcaseTimer = null;
let showcaseResumeTimer = null;
let showcasePointerStartX = null;
let showcasePointerStartY = null;
let showcaseIsHovering = false;
let showcaseIsFocused = false;
let showcaseIsPaused = false;


/*
    PLATFORM FEE

    IMPORTANT:

    This is for DISPLAY ONLY.

    The actual 5% must also be
    calculated securely on the
    server/backend before payment.
*/

const PLATFORM_FEE_PERCENTAGE = 5;


/*
    LOAD CART
*/

try {

    cart =
        JSON.parse(
            localStorage.getItem(
                "dreypellaCart"
            )
        ) || [];

}
catch(error) {

    cart = [];

}


/*
    LOAD PRODUCTS
*/

initializeMarketplaceShowcase();

loadProducts();


function loadProducts() {

    showMessage(
        "Loading marketplace..."
    );

    db.collection("products")

        .where(
            "status",
            "==",
            "APPROVED"
        )

        .onSnapshot(

            function(snapshot) {

                products = [];

                snapshot.forEach(
                    function(doc) {

                        products.push({

                            id:
                                doc.id,

                            ...doc.data()

                        });

                    }
                );

                renderMarketplaceShowcase();

                applyFilters();

            },

            function(error) {

                console.error(
                    error
                );

                showMessage(
                    "Unable to load marketplace products."
                );

            }

        );

}



/*
    FEATURED MARKETPLACE SLIDESHOW
    Only approved products explicitly featured by an administrator appear.
*/
function initializeMarketplaceShowcase() {
    if (!marketplaceShowcase || !marketplaceShowcaseViewport) return;

    marketplaceSlidePrevious.addEventListener("click", function() {
        moveMarketplaceSlide(-1, true);
    });
    marketplaceSlideNext.addEventListener("click", function() {
        moveMarketplaceSlide(1, true);
    });

    marketplaceShowcaseTrack.addEventListener("click", function(event) {
        const slide = event.target.closest("[data-product-id]");
        if (!slide) return;
        const product = marketplaceSlides.find(function(item) {
            return item.id === slide.dataset.productId;
        });
        if (!product) return;

        activeCategory = String(product.category || product.categoryName || product.categoryId || "OTHER").trim().toUpperCase().replace(/[\s-]+/g, "_");
        const aliases = { CLOTHING: "FASHION", APPAREL: "FASHION", GROCERY: "GROCERIES" };
        activeCategory = aliases[activeCategory] || activeCategory;
        categoryList.querySelectorAll("button[data-category]").forEach(function(button) {
            const active = button.dataset.category === activeCategory;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        searchInput.value = "";
        applyFilters();
        const productCard = Array.from(productGrid.querySelectorAll(".product-card")).find(function(card) {
            return card.dataset.productCardId === product.id;
        });
        if (productCard) productCard.scrollIntoView({ behavior: "smooth", block: "center" });
        pauseMarketplaceShowcaseForInteraction();
    });

    marketplaceShowcaseViewport.addEventListener("pointerdown", function(event) {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        showcasePointerStartX = event.clientX;
        showcasePointerStartY = event.clientY;
        pauseMarketplaceShowcaseForInteraction();
    });
    marketplaceShowcaseViewport.addEventListener("pointerup", function(event) {
        if (showcasePointerStartX === null) return;
        const deltaX = event.clientX - showcasePointerStartX;
        const deltaY = event.clientY - showcasePointerStartY;
        showcasePointerStartX = null;
        showcasePointerStartY = null;
        if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY)) {
            moveMarketplaceSlide(deltaX < 0 ? 1 : -1, true);
        } else {
            resumeMarketplaceShowcaseSoon();
        }
    });
    marketplaceShowcaseViewport.addEventListener("pointercancel", function() {
        showcasePointerStartX = null;
        showcasePointerStartY = null;
        resumeMarketplaceShowcaseSoon();
    });

    marketplaceShowcase.addEventListener("mouseenter", function() {
        showcaseIsHovering = true;
        stopMarketplaceShowcaseTimer();
    });
    marketplaceShowcase.addEventListener("mouseleave", function() {
        showcaseIsHovering = false;
        resumeMarketplaceShowcaseSoon();
    });
    marketplaceShowcase.addEventListener("focusin", function() {
        showcaseIsFocused = true;
        stopMarketplaceShowcaseTimer();
    });
    marketplaceShowcase.addEventListener("focusout", function() {
        window.setTimeout(function() {
            showcaseIsFocused = marketplaceShowcase.contains(document.activeElement);
            if (!showcaseIsFocused) resumeMarketplaceShowcaseSoon();
        }, 0);
    });
    marketplaceShowcaseViewport.addEventListener("keydown", function(event) {
        if (event.key === "ArrowLeft") {
            event.preventDefault();
            moveMarketplaceSlide(-1, true);
        } else if (event.key === "ArrowRight") {
            event.preventDefault();
            moveMarketplaceSlide(1, true);
        }
    });
    document.addEventListener("visibilitychange", function() {
        if (document.hidden) stopMarketplaceShowcaseTimer();
        else resumeMarketplaceShowcaseSoon();
    });
}

function renderMarketplaceShowcase() {
    if (!marketplaceShowcase || !marketplaceShowcaseTrack) return;
    marketplaceSlides = products.filter(function(product) {
        if (String(product.status || "").toUpperCase() !== "APPROVED") return false;
        if (product.marketplaceSlideEnabled !== true) return false;
        if (product.isActive === false || product.isDeleted === true) return false;
        const offerExpiry = getMarketplaceOfferExpiry(product);
        const hasOfferExpiry = Boolean(product.offerEndsAt || product.discountEndsAt || product.promotionEndsAt);
        if (hasOfferExpiry && (!offerExpiry || offerExpiry <= Date.now())) return false;
        const stock = product.stockQuantity ?? product.stock;
        if (stock !== undefined && stock !== null && Number(stock) <= 0) return false;
        return true;
    }).sort(function(a, b) {
        return Number(a.marketplaceSlideOrder || 0) - Number(b.marketplaceSlideOrder || 0);
    });

    marketplaceShowcase.hidden = marketplaceSlides.length === 0;
    if (!marketplaceSlides.length) {
        marketplaceShowcaseTrack.innerHTML = "";
        marketplaceShowcaseIndicators.innerHTML = "";
        stopMarketplaceShowcaseTimer();
        return;
    }
    if (currentMarketplaceSlideIndex >= marketplaceSlides.length) currentMarketplaceSlideIndex = 0;

    marketplaceShowcaseTrack.innerHTML = marketplaceSlides.map(function(product, index) {
        const imageUrl = getSafeMarketplaceImage(product.imageUrl || product.image || "");
        const name = product.name || product.productName || "Marketplace product";
        const description = String(product.description || "").trim().slice(0, 170);
        const category = product.category || "Marketplace";
        const offer = getValidMarketplaceOffer(product);
        const price = Number(product.customerPrice ?? product.vendorPrice ?? product.price ?? 0);
        const image = imageUrl
            ? '<img src="' + escapeHTML(imageUrl) + '" alt="" loading="' + (index === 0 ? "eager" : "lazy") + '">'
            : '<span class="marketplace-showcase-placeholder" aria-hidden="true">🛍️</span>';

        return '<button type="button" class="marketplace-slide-link" data-product-id="' + escapeHTML(product.id) + '" aria-label="View ' + escapeHTML(name) + '">' +
            '<span class="marketplace-slide-image">' + image + '</span>' +
            '<span class="marketplace-slide-copy">' +
                '<span class="marketplace-slide-kicker">' + escapeHTML(category) + '</span>' +
                (offer ? '<span class="marketplace-slide-offer">' + escapeHTML(offer.label) + '</span>' : '') +
                '<strong>' + escapeHTML(name) + '</strong>' +
                (description ? '<span class="marketplace-slide-description">' + escapeHTML(description) + '</span>' : '') +
                '<span class="marketplace-slide-price">₦' + formatMoney(price) + '</span>' +
                '<span class="marketplace-slide-cta">View product <span aria-hidden="true">→</span></span>' +
            '</span></button>';
    }).join("");

    marketplaceShowcaseIndicators.innerHTML = marketplaceSlides.map(function(product, index) {
        return '<span class="marketplace-showcase-indicator' +
            (index === currentMarketplaceSlideIndex ? ' active' : '') + '"></span>';
    }).join("");
    updateMarketplaceShowcasePosition();
    scheduleMarketplaceShowcase();
}

function updateMarketplaceShowcasePosition() {
    if (!marketplaceShowcaseTrack) return;
    marketplaceShowcaseTrack.style.transform = "translateX(-" + (currentMarketplaceSlideIndex * 100) + "%)";
    marketplaceShowcase.dataset.activeProductId =
        marketplaceSlides[currentMarketplaceSlideIndex].id;
    marketplaceShowcaseTrack.querySelectorAll(".marketplace-slide-link").forEach(function(slide, index) {
        const active = index === currentMarketplaceSlideIndex;
        slide.setAttribute("aria-hidden", String(!active));
        slide.tabIndex = active ? 0 : -1;
    });
    marketplaceShowcaseIndicators.querySelectorAll(".marketplace-showcase-indicator").forEach(function(dot, index) {
        dot.classList.toggle("active", index === currentMarketplaceSlideIndex);
    });
    const multiple = marketplaceSlides.length > 1;
    marketplaceSlidePrevious.hidden = !multiple;
    marketplaceSlideNext.hidden = !multiple;
}

function moveMarketplaceSlide(direction, userInitiated) {
    if (marketplaceSlides.length < 2) return;
    currentMarketplaceSlideIndex = (currentMarketplaceSlideIndex + direction + marketplaceSlides.length) % marketplaceSlides.length;
    updateMarketplaceShowcasePosition();
    if (userInitiated) pauseMarketplaceShowcaseForInteraction();
    else scheduleMarketplaceShowcase();
}

function stopMarketplaceShowcaseTimer() {
    if (showcaseTimer) window.clearTimeout(showcaseTimer);
    showcaseTimer = null;
}

function scheduleMarketplaceShowcase() {
    stopMarketplaceShowcaseTimer();
    if (marketplaceSlides.length < 2 || showcaseIsHovering || showcaseIsFocused ||
        showcaseIsPaused || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    showcaseTimer = window.setTimeout(function() {
        moveMarketplaceSlide(1, false);
    }, 5000);
}

function pauseMarketplaceShowcaseForInteraction() {
    showcaseIsPaused = true;
    stopMarketplaceShowcaseTimer();
    if (showcaseResumeTimer) window.clearTimeout(showcaseResumeTimer);
    showcaseResumeTimer = window.setTimeout(function() {
        showcaseIsPaused = false;
        scheduleMarketplaceShowcase();
    }, 9000);
}

function resumeMarketplaceShowcaseSoon() {
    if (showcaseResumeTimer) window.clearTimeout(showcaseResumeTimer);
    showcaseResumeTimer = window.setTimeout(function() {
        if (!showcaseIsHovering && !showcaseIsFocused) {
            showcaseIsPaused = false;
            scheduleMarketplaceShowcase();
        }
    }, 1500);
}

function getMarketplaceOfferExpiry(product) {
    const value = product.offerEndsAt || product.discountEndsAt || product.promotionEndsAt;
    if (!value) return null;
    if (typeof value.toMillis === "function") return value.toMillis();
    if (typeof value.toDate === "function") return value.toDate().getTime();
    if (value instanceof Date) return value.getTime();
    if (typeof value === "number") return value < 1000000000000 ? value * 1000 : value;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function getValidMarketplaceOffer(product) {
    const expiry = getMarketplaceOfferExpiry(product);
    if (!expiry || expiry <= Date.now()) return null;
    const original = Number(product.originalPrice ?? product.compareAtPrice ?? product.regularPrice ?? 0);
    const current = Number(product.vendorPrice ?? product.price ?? 0);
    if (!Number.isFinite(original) || !Number.isFinite(current) || original <= current || current <= 0) return null;
    const percentage = Math.round(((original - current) / original) * 100);
    if (percentage <= 0 || percentage >= 100) return null;
    return { label: percentage + "% OFF" };
}

function getSafeMarketplaceImage(value) {
    try {
        const url = new URL(String(value), window.location.origin);
        return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
        return "";
    }
}


/*
    CATEGORY
*/

if (categoryList) {
    categoryList.addEventListener("click", function(event) {
        const button = event.target.closest("button[data-category]");
        if (!button || !categoryList.contains(button)) return;

        activeCategory = String(button.dataset.category || "ALL").trim().toUpperCase();

        categoryList.querySelectorAll("button[data-category]").forEach(function(item) {
            const isActive = item === button;
            item.classList.toggle("active", isActive);
            item.setAttribute("aria-pressed", String(isActive));
        });

        applyFilters();
    });

    categoryList.querySelectorAll("button[data-category]").forEach(function(button) {
        button.classList.remove("active");
        button.setAttribute("aria-pressed", "false");
    });

    const initialCategory = categoryList.querySelector('button[data-category="ALL"]');
    if (initialCategory) {
        initialCategory.classList.add("active");
        initialCategory.setAttribute("aria-pressed", "true");
    }
}


/*
    SEARCH
*/

if (searchButton) {
    searchButton.type = "button";
    searchButton.addEventListener("click", applyFilters);
}

if (searchInput) {
    searchInput.addEventListener("input", applyFilters);
    searchInput.addEventListener("keydown", function(event) {
        if (event.key === "Enter") {
            event.preventDefault();
            applyFilters();
            searchInput.blur();
        }
    });
}

if (sortProducts) {
    sortProducts.addEventListener("change", applyFilters);
}

document.addEventListener("keydown", function(event) {
    if (event.key === "Escape" && cartPanel && !cartPanel.classList.contains("hidden")) {
        closeCartPanel();
    }
});


function applyFilters() {

    const search =
        searchInput.value
            .trim()
            .toLowerCase();


    filteredProducts =
        products.filter(
            function(product) {

                const productCategory = String(product.category || "OTHER")
                    .trim()
                    .toUpperCase()
                    .replace(/[\s-]+/g, "_");
                const categoryAliases = {
                    CLOTHING: "FASHION",
                    APPAREL: "FASHION",
                    GROCERY: "GROCERIES",
                    GENERAL: "OTHER",
                    MISCELLANEOUS: "OTHER",
                    CLOTHES: "FASHION",
                    FOOD_AND_DRINKS: "FOOD",
                    FOOD_SNACKS: "FOOD",
                    MOBILE_PHONES: "ELECTRONICS",
                    PHONES: "ELECTRONICS"
                };
                const normalizedCategory =
                    categoryAliases[productCategory] || productCategory;
                const matchesCategory =
                    activeCategory === "ALL" ||
                    normalizedCategory === activeCategory ||
                    (activeCategory === "FOOD" && normalizedCategory.startsWith("FOOD_")) ||
                    (activeCategory === "FASHION" && normalizedCategory.startsWith("FASHION_")) ||
                    (activeCategory === "GROCERIES" && normalizedCategory.startsWith("GROCERY_"));


                const searchableText = (

                    product.name ||
                    ""

                ).toLowerCase();


                const description = (

                    product.description ||
                    ""

                ).toLowerCase();


                const matchesSearch =
                    !search ||
                    searchableText.includes(search) ||
                    description.includes(search);


                return (
                    matchesCategory &&
                    matchesSearch
                );

            }
        );


    sortProductsList();

    renderProducts();

}


/*
    SORT
*/

function sortProductsList() {

    const value =
        sortProducts.value;


    if (
        value === "priceLow"
    ) {

        filteredProducts.sort(
            function(a, b) {

                return Number(
                    a.customerPrice ??
                    a.vendorPrice ??
                    a.price ??
                    0
                ) -
                Number(
                    b.customerPrice ??
                    b.vendorPrice ??
                    b.price ??
                    0
                );

            }
        );

    }


    if (
        value === "priceHigh"
    ) {

        filteredProducts.sort(
            function(a, b) {

                return Number(
                    b.customerPrice ??
                    b.vendorPrice ??
                    b.price ??
                    0
                ) -
                Number(
                    a.customerPrice ??
                    a.vendorPrice ??
                    a.price ??
                    0
                );

            }
        );

    }


    if (
        value === "newest"
    ) {

        filteredProducts.sort(
            function(a, b) {

                return getTimestamp(
                    b.createdAt
                ) -
                getTimestamp(
                    a.createdAt
                );

            }
        );

    }

}


/*
    RENDER
*/

function renderProducts() {

    productGrid.innerHTML = "";


    if (
        filteredProducts.length === 0
    ) {

        productGrid.innerHTML = `

            <div class="message">

                No products found.

            </div>

        `;

        return;

    }


    filteredProducts.forEach(
        function(product) {

            productGrid.appendChild(
                createProductCard(
                    product
                )
            );

        }
    );

}


function createProductCard(product) {

    const card =
        document.createElement(
            "article"
        );


    const vendorPrice =
        Number(
            product.vendorPrice ??
            product.price ??
            0
        );

    const customerPrice =
        Number(
            product.customerPrice ??
            calculateCustomerPrice(
                vendorPrice
            )
        );


    card.className =
        "product-card";
    card.dataset.productCardId = product.id;


    card.innerHTML = `

        <img
            class="product-image"
            src="${
                escapeHTML(
                    product.imageUrl ||
                    "https://via.placeholder.com/500x400?text=Dreypella"
                )
            }"
            alt="${
                escapeHTML(
                    product.name
                )
            }"
        >


        <div class="product-content">

            <span class="product-category">

                ${escapeHTML(
                    product.category
                )}

            </span>


            <h3 class="product-name">

                ${escapeHTML(
                    product.name
                )}

            </h3>


            <div class="product-vendor">

                ${
                    escapeHTML(
                        product.vendorName ||
                        "Dreypella Vendor"
                    )
                }

            </div>


            <div class="product-price">

                ₦${formatMoney(
                    customerPrice
                )}

            </div>


            <div class="platform-note">

                Includes marketplace platform charge

            </div>


            <button
                class="add-cart"
                data-id="${product.id}"
            >

                ADD TO CART

            </button>

        </div>

    `;


    card
        .querySelector(".add-cart")
        .addEventListener(
            "click",
            function() {

                addToCart(
                    product
                );

            }
        );


    return card;

}


/*
    5% PLATFORM FEE
*/

function calculatePlatformFee(
    vendorPrice
) {

    return (
        Number(vendorPrice || 0) *
        PLATFORM_FEE_PERCENTAGE /
        100
    );

}


function calculateCustomerPrice(
    vendorPrice
) {

    return (
        Number(vendorPrice || 0) +
        calculatePlatformFee(
            vendorPrice
        )
    );

}


/*
    CART
*/

function addToCart(product) {

    const existing =
        cart.find(
            function(item) {

                return item.productId ===
                    product.id;

            }
        );


    if (existing) {

        existing.quantity += 1;

    }
    else {

        cart.push({

            productId:
                product.id,

            name:
                product.name,

            vendorId:
                product.vendorId,

            vendorName:
                product.vendorName,

            vendorPrice:
                Number(
                    product.vendorPrice ??
                    product.price ??
                    0
                ),

            platformFee:
                Number(
                    product.platformFee ??
                    calculatePlatformFee(
                        product.vendorPrice ??
                        product.price ??
                        0
                    )
                ),

            customerPrice:
                Number(
                    product.customerPrice ??
                    calculateCustomerPrice(
                        product.vendorPrice ??
                        product.price ??
                        0
                    )
                ),

            quantity:
                1,

            imageUrl:
                product.imageUrl || "",

            category:
                product.category || ""

        });

    }


    saveCart();

    renderCart();

    openCart();

}


/*
    REMOVE
*/

function removeFromCart(
    productId
) {

    cart =
        cart.filter(
            function(item) {

                return item.productId !==
                    productId;

            }
        );


    saveCart();

    renderCart();

}


/*
    QUANTITY
*/

function changeQuantity(
    productId,
    amount
) {

    const item =
        cart.find(
            function(item) {

                return item.productId ===
                    productId;

            }
        );


    if (!item) {

        return;

    }


    item.quantity += amount;


    if (
        item.quantity <= 0
    ) {

        removeFromCart(
            productId
        );

        return;

    }


    saveCart();

    renderCart();

}


/*
    RENDER CART
*/

function renderCart() {

    cartItems.innerHTML = "";


    let subtotal = 0;

    let fee = 0;


    cart.forEach(
        function(item) {

            const itemSubtotal =
                item.vendorPrice *
                item.quantity;


            const itemFee =
                calculatePlatformFee(
                    itemSubtotal
                );


            subtotal +=
                itemSubtotal;

            fee +=
                itemFee;


            const customerItemTotal =
                itemSubtotal +
                itemFee;


            const element =
                document.createElement(
                    "div"
                );


            element.className =
                "cart-item";


            element.innerHTML = `

                <div>

                    <strong>
                        ${escapeHTML(
                            item.name
                        )}
                    </strong>

                    <div>
                        ₦${formatMoney(
                            customerItemTotal
                        )}
                    </div>

                    <small>
                        Quantity:
                        ${item.quantity}
                    </small>

                </div>


                <div>

                    <button
                        onclick="changeQuantity(
                            '${item.productId}',
                            -1
                        )"
                    >
                        −
                    </button>


                    <button
                        onclick="changeQuantity(
                            '${item.productId}',
                            1
                        )"
                    >
                        +
                    </button>


                    <button
                        onclick="removeFromCart(
                            '${item.productId}'
                        )"
                    >
                        ×
                    </button>

                </div>

            `;


            cartItems.appendChild(
                element
            );

        }
    );


    cartSubtotal.textContent =
        "₦" +
        formatMoney(
            subtotal
        );


    cartPlatformFee.textContent =
        "₦" +
        formatMoney(
            fee
        );


    cartTotal.textContent =
        "₦" +
        formatMoney(
            subtotal + fee
        );


    cartCount.textContent =
        cart.reduce(
            function(total, item) {

                return total +
                    item.quantity;

            },
            0
        );

}


/*
    SAVE CART
*/

function saveCart() {

    localStorage.setItem(
        "dreypellaCart",
        JSON.stringify(
            cart
        )
    );

}


/*
    CART UI
*/

cartButton.addEventListener(
    "click",
    openCart
);


closeCart.addEventListener(
    "click",
    closeCartPanel
);


cartOverlay.addEventListener(
    "click",
    closeCartPanel
);


function openCart() {

    cartPanel.classList.remove(
        "hidden"
    );

    cartOverlay.classList.remove(
        "hidden"
    );

    renderCart();

}


function closeCartPanel() {

    cartPanel.classList.add(
        "hidden"
    );

    cartOverlay.classList.add(
        "hidden"
    );

}


/*
    CHECKOUT
*/

checkoutButton.addEventListener(
    "click",
    function() {

        if (
            cart.length === 0
        ) {

            alert(
                "Your cart is empty."
            );

            return;

        }


        if (
            !auth.currentUser
        ) {

            window.location.href =
                "login.html?returnUrl=customer-checkout.html";

            return;

        }


        /* Continue to the existing customer checkout flow. */

        window.location.href =
            "customer-checkout.html";

    }
);


/*
    HELPERS
*/

function showMessage(message) {

    productMessage.textContent =
        message;

}


function formatMoney(amount) {

    return Number(
        amount
    ).toLocaleString(
        "en-NG",
        {
            maximumFractionDigits:
                2
        }
    );

}


function getTimestamp(value) {

    if (
        value &&
        value.toMillis
    ) {

        return value.toMillis();

    }


    return 0;

}


function escapeHTML(value) {

    if (
        value === undefined ||
        value === null
    ) {

        return "";

    }


    return String(value)

        .replace(
            /&/g,
            "&amp;"
        )

        .replace(
            /</g,
            "&lt;"
        )

        .replace(
            />/g,
            "&gt;"
        )

        .replace(
            /"/g,
            "&quot;"
        )

        .replace(
            /'/g,
            "&#039;"
        );

}


renderCart();

/* Open the shared Marketplace cart when returning from a vendor storefront. */
if (new URLSearchParams(window.location.search).get("openCart") === "1") {
    window.addEventListener("load", function() {
        if (cart && cart.length) openCart();
    });
}
