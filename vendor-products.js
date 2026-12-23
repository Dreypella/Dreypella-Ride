/* =========================================
   DREYPELLA RIDE
   VENDOR PRODUCT MANAGEMENT
   ========================================= */


/* FIREBASE */

const auth =
    firebase.auth();

const db =
    firebase.firestore();

const storage =
    firebase.storage();


/* =========================================
   CONFIGURATION
   ========================================= */

const PLATFORM_FEE_RATE =
    0.05;


/* =========================================
   ELEMENTS
   ========================================= */

const productsGrid =
    document.getElementById(
        "productsGrid"
    );

const totalProducts =
    document.getElementById(
        "totalProducts"
    );

const activeProducts =
    document.getElementById(
        "activeProducts"
    );

const outOfStockProducts =
    document.getElementById(
        "outOfStockProducts"
    );

const categoryCount =
    document.getElementById(
        "categoryCount"
    );

const productSearch =
    document.getElementById(
        "productSearch"
    );

const categoryFilter =
    document.getElementById(
        "categoryFilter"
    );

const statusFilter =
    document.getElementById(
        "statusFilter"
    );

const addProductButton =
    document.getElementById(
        "addProductButton"
    );

const productModal =
    document.getElementById(
        "productModal"
    );

const closeModal =
    document.getElementById(
        "closeModal"
    );

const productForm =
    document.getElementById(
        "productForm"
    );

const modalTitle =
    document.getElementById(
        "modalTitle"
    );

const productId =
    document.getElementById(
        "productId"
    );

const productName =
    document.getElementById(
        "productName"
    );

const productCategory =
    document.getElementById(
        "productCategory"
    );

const productDescription =
    document.getElementById(
        "productDescription"
    );

const vendorPrice =
    document.getElementById(
        "vendorPrice"
    );

const stockQuantity =
    document.getElementById(
        "stockQuantity"
    );

const productVariants =
    document.getElementById(
        "productVariants"
    );

const productImageCamera =
    document.getElementById("productImageCamera");

const productImageUpload =
    document.getElementById("productImageUpload");

const productImagePreviewWrap =
    document.getElementById("productImagePreviewWrap");

const productImagePreview =
    document.getElementById("productImagePreview");

const productImagePreviewLabel =
    document.getElementById("productImagePreviewLabel");

let currentProductImageUrl = "";
let currentProductImagePath = "";

const productStatus =
    document.getElementById(
        "productStatus"
    );

const formMessage =
    document.getElementById(
        "formMessage"
    );

const saveProductButton =
    document.getElementById(
        "saveProductButton"
    );

const vendorPricePreview =
    document.getElementById(
        "vendorPricePreview"
    );

const platformFeePreview =
    document.getElementById(
        "platformFeePreview"
    );

const customerPricePreview =
    document.getElementById(
        "customerPricePreview"
    );


let allProducts = [];


/* =========================================
   AUTHENTICATION
   ========================================= */

auth.onAuthStateChanged(
    async function(user) {
        if (!user) {
            window.location.href = "login.html";
            return;
        }
        try {
            const profile = await db.collection("users").doc(user.uid).get();
            const vendor = await db.collection("vendors").doc(user.uid).get();
            if (!profile.exists || profile.data().role !== "VENDOR") {
                window.location.replace("customer-dashboard.html");
                return;
            }
            const status = vendor.exists ? String(vendor.data().status || vendor.data().applicationStatus || "PENDING").toUpperCase() : "MISSING";
            if (!vendor.exists || !["APPROVED", "ACTIVE"].includes(status)) {
                window.location.replace("vendor-dashboard.html?application=" + encodeURIComponent(status.toLowerCase()));
                return;
            }
            loadProducts();
        } catch (error) {
            console.error("Vendor access verification failed:", error);
            productsGrid.innerHTML = '<div class="empty">Unable to verify vendor access. Please try again.</div>';
        }
    }
);


/* =========================================
   LOAD PRODUCTS
   ========================================= */

async function loadProducts() {

    productsGrid.innerHTML = `

        <div class="loading">
            Loading products...
        </div>

    `;


    try {

        /*
         * IMPORTANT:
         *
         * Products belong to the
         * currently authenticated vendor.
         */


        const snapshot =
            await db
                .collection("products")
                .where(
                    "vendorId",
                    "==",
                    auth.currentUser.uid
                )
                .get();


        allProducts = [];


        snapshot.forEach(
            function(doc) {

                allProducts.push({

                    id:
                        doc.id,

                    ...doc.data()

                });

            }
        );


        updateSummary();

        renderProducts();


    }
    catch(error) {

        console.error(
            "Product loading error:",
            error
        );


        productsGrid.innerHTML = `

            <div class="empty">

                Unable to load your products.

                <br><br>

                Please refresh the page.

            </div>

        `;

    }

}


/* =========================================
   SUMMARY
   ========================================= */

function updateSummary() {

    const total =
        allProducts.length;


    const active =
        allProducts.filter(
            function(product) {

                return ["ACTIVE", "APPROVED"].includes(product.status);

            }
        ).length;


    const out =
        allProducts.filter(
            function(product) {

                return (
                    Number(
                        product.stockQuantity ||
                        0
                    ) <= 0
                );

            }
        ).length;


    const categories =
        new Set(
            allProducts.map(
                function(product) {

                    return product.category;

                }
            )
        );


    totalProducts.textContent =
        total;


    activeProducts.textContent =
        active;


    outOfStockProducts.textContent =
        out;


    categoryCount.textContent =
        categories.size;

}


/* =========================================
   RENDER PRODUCTS
   ========================================= */

function renderProducts() {

    const search =
        productSearch.value
            .trim()
            .toLowerCase();


    const category =
        categoryFilter.value;


    const status =
        statusFilter.value;


    const filtered =
        allProducts.filter(
            function(product) {


                const matchesSearch =
                    !search ||
                    String(
                        product.name ||
                        ""
                    )
                    .toLowerCase()
                    .includes(search);


                const matchesCategory =
                    category ===
                    "ALL" ||
                    product.category ===
                    category;


                let matchesStatus =
                    true;


                if (
                    status ===
                    "ACTIVE"
                ) {

                    matchesStatus =
                        ["ACTIVE", "APPROVED"].includes(product.status) &&
                        Number(product.stockQuantity || 0) > 0;

                }


                if (
                    status ===
                    "INACTIVE"
                ) {

                    matchesStatus =
                        product.status ===
                        "INACTIVE";

                }


                if (
                    status ===
                    "OUT_OF_STOCK"
                ) {

                    matchesStatus =
                        Number(
                            product.stockQuantity ||
                            0
                        ) <= 0;

                }


                return (
                    matchesSearch &&
                    matchesCategory &&
                    matchesStatus
                );

            }
        );


    productsGrid.innerHTML = "";


    if (
        filtered.length === 0
    ) {

        productsGrid.innerHTML = `

            <div class="empty">

                No products found.

                <br><br>

                <button
                    class="primary-button"
                    onclick="openAddProduct()"
                >
                    ADD YOUR FIRST PRODUCT
                </button>

            </div>

        `;

        return;

    }


    filtered.forEach(
        function(product) {

            productsGrid.appendChild(
                createProductCard(
                    product
                )
            );

        }
    );

}


/* =========================================
   PRODUCT CARD
   ========================================= */

function createProductCard(
    product
) {

    const card =
        document.createElement(
            "article"
        );


    card.className =
        "product-card";


    const vendorAmount =
        Number(
            product.vendorPrice ||
            product.price ||
            0
        );


    const platformFee =
        Number(
            product.platformFee ||
            vendorAmount *
            PLATFORM_FEE_RATE
        );


    const customerAmount =
        Number(
            product.customerPrice ||
            vendorAmount +
            platformFee
        );


    const stock =
        Number(
            product.stockQuantity ||
            0
        );


    let statusClass =
        "active";


    let statusText =
        "ACTIVE";


    if (
        stock <= 0
    ) {

        statusClass =
            "out";

        statusText =
            "OUT OF STOCK";

    }
    else if (!["ACTIVE", "APPROVED"].includes(product.status)) {

        statusClass =
            "inactive";

        statusText =
            "INACTIVE";

    }


    const imageHTML =
        product.imageUrl
            ? `

                <img
                    src="${escapeHTML(
                        product.imageUrl
                    )}"
                    alt="${escapeHTML(
                        product.name
                    )}"
                >

              `
            : `

                <div class="image-placeholder">
                    🛍️
                </div>

              `;


    card.innerHTML = `

        <div class="product-image">

            ${imageHTML}

        </div>


        <div class="product-body">


            <span class="product-category">

                ${escapeHTML(
                    formatCategory(
                        product.category
                    )
                )}

            </span>


            <h3 class="product-name">

                ${escapeHTML(
                    product.name ||
                    "Unnamed Product"
                )}

            </h3>


            <p class="product-description">

                ${escapeHTML(
                    product.description ||
                    "No description"
                )}

            </p>


            <div class="price-row">

                <span class="vendor-price">

                    Vendor:
                    ₦${formatMoney(
                        vendorAmount
                    )}

                </span>


                <span class="customer-price">

                    ₦${formatMoney(
                        customerAmount
                    )}

                </span>

            </div>


            <div class="stock">

                Stock:
                ${stock}

            </div>


            <span class="status ${statusClass}">

                ${statusText}

            </span>


            <div class="product-actions">

                <button
                    type="button"
                    class="edit-button"
                >
                    EDIT
                </button>


                <button
                    type="button"
                    class="delete"
                >
                    DELETE
                </button>

            </div>


        </div>

    `;


    card
        .querySelector(
            ".edit-button"
        )
        .addEventListener(
            "click",
            function() {

                openEditProduct(
                    product
                );

            }
        );


    card
        .querySelector(
            ".delete"
        )
        .addEventListener(
            "click",
            function() {

                deleteProduct(
                    product.id
                );

            }
        );


    return card;

}


/* =========================================
   OPEN ADD PRODUCT
   ========================================= */

addProductButton.addEventListener(
    "click",
    openAddProduct
);


function openAddProduct() {

    productForm.reset();
    currentProductImageUrl = "";
    currentProductImagePath = "";
    productImageCamera.value = "";
    productImageUpload.value = "";
    showProductImagePreview("", "");


    productId.value =
        "";


    modalTitle.textContent =
        "Add Product";


    saveProductButton.textContent =
        "SAVE PRODUCT";


    productModal.classList.remove(
        "hidden"
    );


    updatePricePreview();

}


/* =========================================
   OPEN EDIT PRODUCT
   ========================================= */

function openEditProduct(
    product
) {

    productId.value =
        product.id;


    productName.value =
        product.name ||
        "";


    productCategory.value =
        product.category ||
        "";


    productDescription.value =
        product.description ||
        "";


    vendorPrice.value =
        product.vendorPrice ||
        product.price ||
        "";


    stockQuantity.value =
        product.stockQuantity ||
        0;


    productVariants.value =
        Array.isArray(
            product.variants
        )
            ? product.variants.join(", ")
            : product.variants ||
              "";


    currentProductImageUrl = product.imageUrl || "";
    currentProductImagePath = product.imageStoragePath || "";
    productImageCamera.value = "";
    productImageUpload.value = "";
    showProductImagePreview(currentProductImageUrl, "Current product image");


    productStatus.value =
        product.status ||
        "ACTIVE";


    modalTitle.textContent =
        "Edit Product";


    saveProductButton.textContent =
        "UPDATE PRODUCT";


    formMessage.textContent =
        "";


    productModal.classList.remove(
        "hidden"
    );


    updatePricePreview();

}


/* =========================================
   CLOSE MODAL
   ========================================= */

closeModal.addEventListener(
    "click",
    closeProductModal
);


productModal.addEventListener(
    "click",
    function(event) {

        if (
            event.target ===
            productModal
        ) {

            closeProductModal();

        }

    }
);


function closeProductModal() {

    productModal.classList.add("hidden");

}

function showProductImagePreview(url, label) {
    if (!productImagePreviewWrap || !productImagePreview) return;
    if (!url) {
        productImagePreviewWrap.hidden = true;
        productImagePreview.removeAttribute("src");
        productImagePreviewLabel.textContent = "";
        return;
    }
    productImagePreview.src = url;
    productImagePreviewLabel.textContent = label || "Product image";
    productImagePreviewWrap.hidden = false;
}

function handleProductImageSelection(input, otherInput) {
    const file = input.files && input.files[0];
    if (!file) {
        showProductImagePreview(currentProductImageUrl, "Current product image");
        return;
    }
    otherInput.value = "";
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        input.value = "";
        showProductImagePreview(currentProductImageUrl, "Current product image");
        showFormMessage("Please choose a JPG, PNG or WEBP image.", "error");
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        input.value = "";
        showProductImagePreview(currentProductImageUrl, "Current product image");
        showFormMessage("The image must be 5 MB or smaller.", "error");
        return;
    }
    showProductImagePreview(URL.createObjectURL(file), file.name);
    clearMessage(formMessage);
}

productImageCamera.addEventListener("change", function() {
    handleProductImageSelection(productImageCamera, productImageUpload);
});

productImageUpload.addEventListener("change", function() {
    handleProductImageSelection(productImageUpload, productImageCamera);
});


/* =========================================
   PRICE CALCULATION
   ========================================= */

vendorPrice.addEventListener(
    "input",
    updatePricePreview
);


function updatePricePreview() {

    const price =
        Number(
            vendorPrice.value ||
            0
        );


    const platformFee =
        price *
        PLATFORM_FEE_RATE;


    const customerPrice =
        price +
        platformFee;


    vendorPricePreview.textContent =
        "₦" +
        formatMoney(
            price
        );


    platformFeePreview.textContent =
        "₦" +
        formatMoney(
            platformFee
        );


    customerPricePreview.textContent =
        "₦" +
        formatMoney(
            customerPrice
        );

}


/* =========================================
   SAVE PRODUCT
   ========================================= */

productForm.addEventListener(
    "submit",
    saveProduct
);


async function saveProduct(
    event
) {

    event.preventDefault();


    clearMessage(
        formMessage
    );


    const user =
        auth.currentUser;


    if (!user) {

        showFormMessage(
            "Please login again.",
            "error"
        );

        return;

    }


    const name =
        productName.value.trim();


    const category =
        productCategory.value;


    const description =
        productDescription.value.trim();


    const price =
        Number(
            vendorPrice.value
        );


    const stock =
        Number(
            stockQuantity.value
        );


    if (
        !name ||
        !category ||
        !description
    ) {

        showFormMessage(
            "Please complete all required product fields.",
            "error"
        );

        return;

    }


    if (
        price <= 0 ||
        !Number.isFinite(price)
    ) {

        showFormMessage(
            "Please enter a product price greater than ₦0.",
            "error"
        );

        return;

    }


    if (
        stock < 0 ||
        !Number.isInteger(stock)
    ) {

        showFormMessage(
            "Stock quantity must be a whole number.",
            "error"
        );

        return;

    }


    const platformFee =
        Number(
            (
                price *
                PLATFORM_FEE_RATE
            ).toFixed(2)
        );


    const customerPrice =
        Number(
            (
                price +
                platformFee
            ).toFixed(2)
        );


    const variantsText =
        productVariants.value.trim();


    const variants =
        variantsText
            ? variantsText
                .split(",")
                .map(
                    function(item) {

                        return item.trim();

                    }
                )
                .filter(Boolean)
            : [];


    const existingProduct = productId.value
        ? allProducts.find(item => item.id === productId.value)
        : null;
    const selectedImageFile =
        (productImageCamera.files && productImageCamera.files[0]) ||
        (productImageUpload.files && productImageUpload.files[0]);

    const publicContentChanged = Boolean(existingProduct) && (
        String(existingProduct.name || "") !== name ||
        String(existingProduct.category || "") !== category ||
        String(existingProduct.description || "") !== description ||
        Number(existingProduct.vendorPrice ?? existingProduct.price ?? 0) !== price ||
        Boolean(selectedImageFile) ||
        String(existingProduct.imageStoragePath || "") !== String(currentProductImagePath || "") ||
        JSON.stringify(existingProduct.variants || []) !== JSON.stringify(variants)
    );

    const requiresReview = Boolean(existingProduct) &&
        ["APPROVED", "INACTIVE"].includes(existingProduct.status) &&
        publicContentChanged;

    const productData = {

        name:
            name,

        category:
            category,

        description:
            description,

        vendorId:
            user.uid,

        vendorPrice:
            price,

        platformFeeRate:
            5,

        platformFee:
            platformFee,

        customerPrice:
            customerPrice,

        stockQuantity:
            stock,

        variants:
            variants,

        imageUrl:
            currentProductImageUrl || "",

        imageStoragePath:
            currentProductImagePath || "",

        status: (function () {
            if (!existingProduct) return "PENDING_REVIEW";
            if (!["APPROVED", "INACTIVE"].includes(existingProduct.status)) {
                return existingProduct.status || "PENDING_REVIEW";
            }
            if (publicContentChanged) return "PENDING_REVIEW";
            return productStatus.value === "INACTIVE" ? "INACTIVE" : existingProduct.status;
        })(),

        updatedAt:
            firebase.firestore
                .FieldValue
                .serverTimestamp()

    };


    saveProductButton.disabled =
        true;


    saveProductButton.textContent =
        "SAVING...";


    try {

        if (selectedImageFile) {
            if (!["image/jpeg", "image/png", "image/webp"].includes(selectedImageFile.type) ||
                selectedImageFile.size > 5 * 1024 * 1024) {
                throw new Error("Choose a valid image no larger than 5 MB.");
            }
            const safeFileName = selectedImageFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
            const imageRef = storage.ref().child(
                "vendor-products/" + user.uid + "/" + Date.now() + "-" + safeFileName
            );
            const upload = await imageRef.put(selectedImageFile, {
                contentType: selectedImageFile.type
            });
            productData.imageUrl = await upload.ref.getDownloadURL();
            productData.imageStoragePath = upload.ref.fullPath;
            currentProductImageUrl = productData.imageUrl;
            currentProductImagePath = productData.imageStoragePath;
        }

        if (
            productId.value
        ) {

            /*
             * UPDATE
             */

            await db
                .collection("products")
                .doc(
                    productId.value
                )
                .update(
                    productData
                );


            showFormMessage(
                requiresReview
                    ? "Your product changes were submitted for administrator review. The updated listing will appear after approval."
                    : "Product updated successfully.",
                "success"
            );

        }
        else {

            /*
             * CREATE
             */

            productData.createdAt =
                firebase.firestore
                    .FieldValue
                    .serverTimestamp();


            await db
                .collection("products")
                .add(
                    productData
                );


            showFormMessage(
                "Product submitted for administrator review. It will appear in the marketplace after approval.",
                "success"
            );

        }


        await loadProducts();


        setTimeout(
            function() {

                closeProductModal();

            },
            700
        );


    }
    catch(error) {

        console.error(
            "Product save error:",
            error
        );


        const errorCode = String(error && error.code || "").replace("firestore/", "").replace("storage/", "");
        const errorMessage = String(error && error.message || "").toLowerCase();
        let userMessage = "We couldn't save this product. Please try again.";
        if (errorCode.includes("permission-denied") || errorCode.includes("unauthorized")) {
            userMessage = "Your vendor account is not authorised to save products. Confirm that your vendor account is approved, then sign in again.";
        } else if (errorCode.includes("unauthenticated")) {
            userMessage = "Your session has expired. Sign in again and retry.";
        } else if (errorMessage.includes("storage/unauthorized")) {
            userMessage = "The product image upload was blocked. Confirm your vendor approval and try another JPG, PNG or WEBP image (maximum 5 MB).";
        } else if (errorCode.includes("quota") || errorCode.includes("unavailable") || errorCode.includes("network")) {
            userMessage = "The service is temporarily unavailable. Check your connection and try again.";
        } else if (errorCode.includes("invalid-argument") || errorMessage.includes("invalid data")) {
            userMessage = "Some product information is invalid. Check the price, stock quantity and required fields.";
        }
        showFormMessage(userMessage + (errorCode ? " (" + errorCode + ")" : ""), "error");

    }
    finally {

        saveProductButton.disabled =
            false;


        saveProductButton.textContent =
            productId.value
                ? "UPDATE PRODUCT"
                : "SAVE PRODUCT";

    }

}


/* =========================================
   DELETE PRODUCT
   ========================================= */

async function deleteProduct(
    id
) {

    const confirmed =
        window.confirm(
            "Are you sure you want to delete this product?"
        );


    if (!confirmed) {

        return;

    }


    try {

        await db
            .collection("products")
            .doc(id)
            .delete();


        showMessage(
            "Product deleted successfully.",
            "success"
        );


        await loadProducts();

    }
    catch(error) {

        console.error(
            "Delete product error:",
            error
        );


        showMessage(
            "Unable to delete product.",
            "error"
        );

    }

}


/* =========================================
   FILTER EVENTS
   ========================================= */

productSearch.addEventListener(
    "input",
    renderProducts
);


categoryFilter.addEventListener(
    "change",
    renderProducts
);


statusFilter.addEventListener(
    "change",
    renderProducts
);


/* =========================================
   CATEGORY
   ========================================= */

function formatCategory(
    category
) {

    const categories = {

        FOOD:
            "Food",

        FASHION:
            "Clothes / Fashion",

        ELECTRONICS:
            "Electronics",

        GROCERIES:
            "Groceries",

        BEAUTY:
            "Beauty / Cosmetics",

        ACCESSORIES:
            "Accessories",

        SERVICES:
            "Services",

        OTHER:
            "Other"

    };


    return (
        categories[category] ||
        "Other"
    );

}


/* =========================================
   MONEY
   ========================================= */

function formatMoney(
    amount
) {

    return Number(
        amount || 0
    ).toLocaleString(
        "en-NG",
        {
            minimumFractionDigits:
                0,

            maximumFractionDigits:
                2
        }
    );

}


/* =========================================
   MESSAGE
   ========================================= */

function showMessage(
    message,
    type
) {

    const element =
        document.getElementById(
            "productMessage"
        );


    element.textContent =
        message;


    element.className =
        "message " +
        type;

}


function showFormMessage(
    message,
    type
) {

    formMessage.textContent =
        message;


    formMessage.className =
        "message " +
        type;

}


function clearMessage(
    element
) {

    element.textContent =
        "";

    element.className =
        "message";

}


/* =========================================
   HTML SECURITY
   ========================================= */

function escapeHTML(
    value
) {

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