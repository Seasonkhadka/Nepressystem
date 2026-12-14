/**
 * cloud.js — Google sign-in and Realtime Database sync.
 *
 * Each signed-in Google account gets one private node at users/{uid}.
 * Local typing still writes to localStorage immediately; cloud writes are
 * debounced. A live listener applies the other device's saves as they happen.
 *
 * Depends on: firebase-config.js, Firebase compat SDK, state.js, main.js
 * (rerenderAllFromState — resolved when auth events fire).
 */

var CLOUD_SAVE_DELAY_MS = 900;
var cloudUser = null;
var cloudSaveTimer = null;
var skipCloudSave = false;
var firebaseAppReady = false;
var cloudDb = null;
var cloudAuth = null;
var liveUserRef = null;
var lastWriteAt = 0;
var applyingRemote = false;

function isFirebaseConfigured(){
  return !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId &&
    FIREBASE_CONFIG.apiKey.indexOf("PASTE_") !== 0 && FIREBASE_CONFIG.apiKey.length > 8);
}

function userRef(){
  if (!cloudDb || !cloudUser) return null;
  return cloudDb.ref("users/" + cloudUser.uid);
}

function setAuthStatus(text){
  var node = el("auth-status");
  if (node) node.textContent = text || "";
}

function renderAuthBar(){
  var signIn = el("btn-sign-in");
  var userBox = el("auth-user");
  if (!signIn || !userBox) return;

  if (!cloudUser){
    signIn.hidden = false;
    userBox.hidden = true;
    if (el("auth-hint") && !el("auth-hint").classList.contains("error")){
      setAuthHint("Use the same Google account on every device.");
    }
    return;
  }

  signIn.hidden = true;
  userBox.hidden = false;
  setAuthHint("");
  el("auth-name").textContent = cloudUser.displayName || cloudUser.email || "Signed in";
  var photo = el("auth-photo");
  if (cloudUser.photoURL){
    photo.src = cloudUser.photoURL;
    photo.hidden = false;
  } else {
    photo.removeAttribute("src");
    photo.hidden = true;
  }
}

function payloadFromState(){
  var copy = JSON.parse(JSON.stringify(STATE));
  copy.ingredients = asArray(copy.ingredients).map(function(i){
    i.purchases = asArray(i.purchases);
    return i;
  });
  copy.lumps = asArray(copy.lumps);
  copy.assets = asArray(copy.assets);
  copy.laborShifts = asArray(copy.laborShifts);
  copy.laborSalaries = asArray(copy.laborSalaries);
  copy.overheadBills = asArray(copy.overheadBills);
  copy.overheadFixedItems = asArray(copy.overheadFixedItems);
  copy.overheadFixedDefaults = asArray(copy.overheadFixedDefaults);
  copy.overheadFixedArchive = copy.overheadFixedArchive && typeof copy.overheadFixedArchive === "object" ? copy.overheadFixedArchive : {};
  copy.overheadVariableRates = copy.overheadVariableRates && typeof copy.overheadVariableRates === "object" ? copy.overheadVariableRates : {};
  copy.dayArchive = copy.dayArchive && typeof copy.dayArchive === "object" ? copy.dayArchive : {};
  copy.days = normalizeDays(copy.days, copy.year, copy.month);
  return copy;
}

function scheduleCloudSave(){
  if (skipCloudSave || applyingRemote || !firebaseAppReady || !cloudUser) return;
  setAuthStatus("Saving…");
  if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(flushCloudSave, CLOUD_SAVE_DELAY_MS);
}

function flushCloudSave(){
  if (cloudSaveTimer){
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
  }
  var ref = userRef();
  if (!cloudUser || !ref) return Promise.resolve();
  lastWriteAt = Date.now();
  return ref.set({
    data: payloadFromState(),
    updatedAt: lastWriteAt
  }).then(function(){
    setAuthStatus("Saved to your Google account");
  }).catch(function(err){
    console.warn("Cloud save failed", err);
    var hint = (err && err.message) ? err.message : "Couldn't reach the cloud";
    setAuthStatus("Cloud save failed — still saved on this device");
    if (/permission|denied|401|403/i.test(hint)){
      window.alert(
        "Google signed in, but the database blocked the save.\n\n" +
        "In Firebase: Realtime Database → Rules, paste the rules from database.rules.json and Publish."
      );
    }
  });
}

function applyCloudState(cloudState){
  skipCloudSave = true;
  applyingRemote = true;
  replaceState(JSON.parse(JSON.stringify(cloudState)));
  rerenderAllFromState();
  skipCloudSave = false;
  applyingRemote = false;
}

function cloudRecord(snap){
  var val = snap && snap.val ? snap.val() : null;
  if (!val || !val.data) return null;
  return val;
}

function syncOnSignIn(){
  var ref = userRef();
  if (!ref) return Promise.resolve();
  setAuthStatus("Loading your data…");
  return ref.once("value").then(function(snap){
    var rec = cloudRecord(snap);
    var cloudState = rec ? rec.data : null;
    var cloudHas = stateHasUserData(cloudState);
    var localHas = stateHasUserData(STATE);

    if (rec && rec.updatedAt) lastWriteAt = rec.updatedAt;

    var pending = Promise.resolve();
    if (cloudHas && localHas && statesDiffer(STATE, cloudState)){
      var useCloud = window.confirm(
        "This Google account already has saved restaurant data, and this device has different numbers.\n\n" +
        "OK = load the cloud copy (typical on a new phone or laptop).\n" +
        "Cancel = keep this device's numbers and overwrite the cloud."
      );
      if (useCloud) applyCloudState(cloudState);
      else pending = flushCloudSave();
    } else if (cloudHas && !localHas){
      applyCloudState(cloudState);
    } else if (localHas && !cloudHas){
      pending = flushCloudSave();
    }
    return pending.then(function(){
      setAuthStatus("Saved to your Google account");
      startLiveSync();
    });
  }).catch(function(err){
    console.warn("Cloud load failed", err);
    setAuthStatus("Couldn't load cloud data — using this device");
    startLiveSync();
  });
}

function startLiveSync(){
  var ref = userRef();
  if (!ref) return;
  stopLiveSync();
  liveUserRef = ref;
  liveUserRef.on("value", function(snap){
    if (applyingRemote || skipCloudSave) return;
    var rec = cloudRecord(snap);
    if (!rec) return;
    if (rec.updatedAt && rec.updatedAt === lastWriteAt) return;
    if (!stateHasUserData(rec.data)) return;
    if (!statesDiffer(STATE, rec.data)){
      if (rec.updatedAt) lastWriteAt = rec.updatedAt;
      return;
    }
    lastWriteAt = rec.updatedAt || Date.now();
    applyCloudState(rec.data);
    setAuthStatus("Updated from another device");
  });
}

function stopLiveSync(){
  if (liveUserRef){
    liveUserRef.off("value");
    liveUserRef = null;
  }
}

var AUTH_REDIRECT_KEY = "nepres-auth-redirect";

function enableSignInButton(){
  var btn = el("btn-sign-in");
  if (btn) btn.disabled = false;
}

function markRedirectPending(){
  try { sessionStorage.setItem(AUTH_REDIRECT_KEY, String(Date.now())); } catch (e){}
}

function clearRedirectPending(){
  try { sessionStorage.removeItem(AUTH_REDIRECT_KEY); } catch (e){}
}

function hadRedirectPending(){
  try { return !!sessionStorage.getItem(AUTH_REDIRECT_KEY); } catch (e){ return false; }
}

function setAuthHint(text, isError){
  var node = el("auth-hint");
  if (!node) return;
  node.textContent = text || "";
  node.classList.toggle("error", !!isError);
}

function showAuthError(msg){
  if (!msg) return;
  setAuthHint(msg, true);
  window.alert(msg);
}

function authErrorMessage(err){
  var code = err && err.code;
  var raw = (err && err.message) || "";
  if (code === "auth/unauthorized-domain" || code === "auth/unauthorized-continue-uri"){
    return "This site is not allowed to sign in yet. In Firebase: Authentication → Settings → Authorized domains, add seasonkhadka.github.io and localhost.";
  }
  if (code === "auth/operation-not-allowed"){
    return "Google sign-in is not enabled yet. In Firebase: Authentication → Sign-in method → Google → Enable.";
  }
  if (code === "auth/popup-blocked"){
    return "The sign-in popup was blocked. Allow popups for this site, then tap Sign in again.";
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "";
  if (code === "auth/invalid-api-key" || code === "auth/api-key-not-valid."){
    return "Firebase rejected the API key. Check firebase-config.js.";
  }
  if (/referer|referrer/i.test(raw) || code === "auth/requests-from-referer-are-blocked"){
    return "Google blocked this website. In Google Cloud → API key → HTTP referrers, allow https://seasonkhadka.github.io/*";
  }
  if (code === "auth/network-request-failed"){
    return "Network blocked Google sign-in. Use Chrome or Safari on https://seasonkhadka.github.io/Nepressystem/ — not Kakao or Instagram.";
  }
  return raw || "Sign-in failed.";
}

function googleProvider(){
  var provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

function signInWithGoogle(){
  if (!isFirebaseConfigured() || !cloudAuth){
    showAuthError("Google sign-in is still loading — tap again in a moment.");
    return;
  }
  var provider = googleProvider();
  var btn = el("btn-sign-in");
  if (btn) btn.disabled = true;
  setAuthHint("Opening Google…");

  // Popup first. Redirect often comes back to this page with no login and no
  // error, which looks like the button did nothing — especially on a new phone.
  cloudAuth.signInWithPopup(provider).then(function(){
    enableSignInButton();
    clearRedirectPending();
  }).catch(function(err){
    if (err && (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request")){
      enableSignInButton();
      setAuthHint("Sign-in was cancelled. Tap Sign in again.");
      return;
    }
    if (err && err.code === "auth/popup-blocked"){
      setAuthHint("Popup blocked — sending you to Google…");
      markRedirectPending();
      return cloudAuth.signInWithRedirect(provider).catch(function(redirErr){
        enableSignInButton();
        clearRedirectPending();
        showAuthError(authErrorMessage(redirErr));
      });
    }
    enableSignInButton();
    showAuthError(authErrorMessage(err));
  });

  setTimeout(function(){
    if (!cloudUser) enableSignInButton();
  }, 5000);
}

function signOutGoogle(){
  if (cloudSaveTimer){
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
  }
  stopLiveSync();
  if (!cloudAuth) return;
  return flushCloudSave().then(function(){
    return cloudAuth.signOut();
  }).catch(function(){
    return cloudAuth.signOut();
  });
}

function startFirebase(){
  if (typeof firebase === "undefined"){
    showAuthError("Could not load Google sign-in. Check your network and retry.");
    return;
  }
  firebase.initializeApp(FIREBASE_CONFIG);
  cloudAuth = firebase.auth();
  cloudDb = firebase.database();
  firebaseAppReady = true;

  cloudAuth.getRedirectResult().then(function(result){
    enableSignInButton();
    if (result && result.user){
      clearRedirectPending();
      return;
    }
    if (hadRedirectPending() && !cloudAuth.currentUser){
      clearRedirectPending();
      showAuthError("Google did not finish signing you in. Open https://seasonkhadka.github.io/Nepressystem/ in Chrome or Safari (not Kakao), then tap Sign in again.");
    }
  }).catch(function(err){
    enableSignInButton();
    clearRedirectPending();
    showAuthError(authErrorMessage(err));
  });

  cloudAuth.onAuthStateChanged(function(user){
    cloudUser = user || null;
    renderAuthBar();
    if (cloudUser){
      clearRedirectPending();
      syncOnSignIn();
    } else {
      stopLiveSync();
      setAuthStatus("");
    }
  });
}

function loadScript(src){
  return new Promise(function(resolve, reject){
    var s = document.createElement("script");
    s.src = src;
    s.onload = function(){ resolve(); };
    s.onerror = function(){ reject(new Error("Failed to load " + src)); };
    document.head.appendChild(s);
  });
}

function loadFirebaseSdk(){
  var urls = [
    "https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth-compat.js",
    "https://www.gstatic.com/firebasejs/11.6.0/firebase-database-compat.js"
  ];
  var chain = Promise.resolve();
  urls.forEach(function(src){
    chain = chain.then(function(){ return loadScript(src); });
  });
  return chain;
}

function initCloud(){
  renderAuthBar();
  el("btn-sign-in").addEventListener("click", signInWithGoogle);
  el("btn-sign-out").addEventListener("click", signOutGoogle);

  if (!isFirebaseConfigured()){
    showAuthError("Google sign-in is not configured.");
    return;
  }
  setAuthHint("Loading Google sign-in…");
  loadFirebaseSdk().then(function(){
    startFirebase();
    if (!cloudUser && el("auth-hint") && !el("auth-hint").classList.contains("error")){
      setAuthHint("Use the same Google account on every device.");
    }
  }).catch(function(){
    showAuthError("Could not load Google sign-in. Check your network and retry.");
  });
}
