"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const functions = firebase.functions();

const message = document.getElementById("dashboardMessage");
const codeLabel = document.getElementById("referralCode");
const linkInput = document.getElementById("referralLink");
const copyButton = document.getElementById("copyLinkButton");
const whatsappLink = document.getElementById("whatsappShare");
const rows = document.getElementById("referralRows");

let currentReferralUrl = "";

function showMessage(text, isError = false) {
  message.textContent = text;
  message.className = "message show" + (isError ? " error" : "");
}

function getDate(value) {
  if (!value) return "—";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-NG");
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function loadReferrals(user) {
  const result = await functions.httpsCallable("ensureReferralCode")({});
  const code = result.data && result.data.referralCode;
  if (!code) throw new Error("Your referral code could not be prepared.");

  codeLabel.textContent = code;
  const url = new URL("register.html", window.location.href);
  url.searchParams.set("role", "CUSTOMER");
  url.searchParams.set("ref", code);
  currentReferralUrl = url.href;
  linkInput.value = currentReferralUrl;
  copyButton.disabled = false;
  whatsappLink.href = "https://wa.me/?text=" + encodeURIComponent("Join Dreypella Ride using my referral link: " + currentReferralUrl);
  whatsappLink.setAttribute("aria-disabled", "false");

  const snapshot = await db.collection("referrals")
    .where("referrerUserId", "==", user.uid)
    .get();

  const referrals = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  referrals.sort((a, b) => {
    const aDate = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
    const bDate = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
    return bDate - aDate;
  });

  document.getElementById("totalReferrals").textContent = referrals.length;
  document.getElementById("activeReferrals").textContent = referrals.filter(item => String(item.status || "").toUpperCase() === "ACTIVE").length;
  document.getElementById("otherReferrals").textContent = referrals.filter(item => String(item.referredRole || "").toUpperCase() !== "CUSTOMER").length;

  if (!referrals.length) {
    rows.innerHTML = '<tr><td colspan="3" class="empty">No sign-ups have been attributed to your code yet. Share your link to get started.</td></tr>';
    return;
  }

  rows.innerHTML = referrals.map(item => `
    <tr>
      <td>${escapeText(getDate(item.createdAt))}</td>
      <td>${escapeText(String(item.referredRole || "CUSTOMER").replaceAll("_", " "))}</td>
      <td>${escapeText(String(item.status || "PENDING").replaceAll("_", " "))}</td>
    </tr>
  `).join("");
}

auth.onAuthStateChanged(async user => {
  if (!user) {
    window.location.replace("login.html");
    return;
  }

  try {
    const profile = await db.collection("users").doc(user.uid).get();
    if (!profile.exists || profile.data().role !== "AMBASSADOR") {
      window.location.replace("customer-dashboard.html");
      return;
    }

    const name = profile.data().name || user.displayName || user.email || "Ambassador";
    document.getElementById("ambassadorAvatar").textContent = name.trim().charAt(0).toUpperCase();
    await loadReferrals(user);
    showMessage("Your ambassador referral workspace is ready.");
  } catch (error) {
    console.error("Ambassador dashboard error:", error);
    showMessage(error.message || "Unable to load your ambassador workspace.", true);
    rows.innerHTML = '<tr><td colspan="3" class="empty">Referral activity could not be loaded.</td></tr>';
  }
});

copyButton.addEventListener("click", async () => {
  if (!currentReferralUrl) return;
  try {
    await navigator.clipboard.writeText(currentReferralUrl);
    showMessage("Referral link copied. Share it with your network.");
  } catch (error) {
    linkInput.focus();
    linkInput.select();
    showMessage("Select and copy your referral link.");
  }
});

document.getElementById("refreshButton").addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await loadReferrals(user);
    showMessage("Referral activity refreshed.");
  } catch (error) {
    showMessage(error.message || "Unable to refresh referral activity.", true);
  }
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  await auth.signOut();
  window.location.replace("login.html");
});
