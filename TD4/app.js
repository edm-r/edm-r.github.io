// ============================================================================
// CONFIGURATION DE LA QUÊTE (Étapes séquentielles)
// ============================================================================
const TARGET_DISTANCE_METERS = 5;

const QUEST_TEMPLATES = [
    {
        id: "ignis",
        name: "1. Esprit Solaire (Nord-Est)",
        hint: "Dirigez-vous vers le Nord-Est et balayez l'horizon pour le repérer.",
        bearing: 45,
        spawnRadius: 35,     // Apparaît en AR à moins de 35 mètres
        color: new BABYLON.Color3(1, 0.35, 0.1),
        accentColor: new BABYLON.Color3(1, 0.85, 0.2)
    },
    {
        id: "aqua",
        name: "2. Gardien Abyssal (Ouest)",
        hint: "Bien joué ! Une énergie aquatique a été détectée à l'Ouest.",
        bearing: 270,
        spawnRadius: 35,
        color: new BABYLON.Color3(0.1, 0.65, 1),
        accentColor: new BABYLON.Color3(0.5, 0.95, 1)
    },
    {
        id: "terra",
        name: "3. Cristal Ancien (Sud)",
        hint: "Dernière étape : tournez vers le Sud pour sécuriser le Cristal Ancien.",
        bearing: 180,
        spawnRadius: 35,
        color: new BABYLON.Color3(0.2, 0.9, 0.45),
        accentColor: new BABYLON.Color3(0.85, 1, 0.4)
    }
];

// ============================================================================
// ÉTAT GLOBAL DU JEU
// ============================================================================
const state = {
    started: false,
    currentStepIndex: 0,
    capturedIds: JSON.parse(localStorage.getItem("ar_quest_captured") || "[]"),
    userLat: null,
    userLon: null,
    gpsAccuracy: null,
    questSteps: [],
    targetAngleY: 0,
    smoothedAngleY: 0,
    currentBearingToTarget: null,
    currentDistanceToTarget: null,
    isTargetVisibleInAR: false
};

// ============================================================================
// RÉFÉRENCES DOM & BABYLON
// ============================================================================
const canvas = document.getElementById("renderCanvas");
const engine = new BABYLON.Engine(canvas, true);

const ui = {
    startScreen: document.getElementById("startScreen"),
    btnStart: document.getElementById("btnStart"),
    cameraFeed: document.getElementById("cameraFeed"),
    cameraStatus: document.getElementById("cameraStatus"),
    btnRetryCamera: document.getElementById("btnRetryCamera"),
    questTitle: document.getElementById("questTitle"),
    questHint: document.getElementById("questHint"),
    scoreBadge: document.getElementById("scoreBadge"),
    distanceStatus: document.getElementById("distanceStatus"),
    sensorDebug: document.getElementById("sensorDebug"),
    turnLeft: document.getElementById("turnLeft"),
    turnRight: document.getElementById("turnRight"),
    toast: document.getElementById("toast")
};

let scene = null;
let camera = null;
let creatureRoot = null;
let creatureCore = null;
let creatureRing = null;

// ============================================================================
// OUTILS GÉOSPATIAUX (Distance, azimut et destination)
// ============================================================================
const EARTH_RADIUS_METERS = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;

/**
 * Calcule la distance en mètres entre deux coordonnées GPS
 */
function getDistanceMeters(lat1, lon1, lat2, lon2) {
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_METERS * c;
}

/**
 * Calcule le cap (azimut 0° à 360° par rapport au Nord) vers la cible
 */
function getBearingDegrees(lat1, lon1, lat2, lon2) {
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dLambda = toRad(lon2 - lon1);

    const y = Math.sin(dLambda) * Math.cos(phi2);
    const x =
        Math.cos(phi1) * Math.sin(phi2) -
        Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

    return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function getDestination(lat, lon, bearing, distanceMeters) {
    const phi1 = toRad(lat);
    const theta = toRad(bearing);
    const delta = distanceMeters / EARTH_RADIUS_METERS;

    const phi2 = Math.asin(
        Math.sin(phi1) * Math.cos(delta) +
        Math.cos(phi1) * Math.sin(delta) * Math.cos(theta)
    );
    const lambda2 = toRad(lon) + Math.atan2(
        Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
        Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2)
    );

    return { lat: toDeg(phi2), lon: ((toDeg(lambda2) + 540) % 360) - 180 };
}

function createQuestSteps(lat, lon) {
    return QUEST_TEMPLATES.map((template) => ({
        ...template,
        ...getDestination(lat, lon, template.bearing, TARGET_DISTANCE_METERS)
    }));
}

// ============================================================================
// INITIALISATION DE LA SCÈNE 3D BABYLON.JS
// ============================================================================
function createScene() {
    const newScene = new BABYLON.Scene(engine);
    newScene.clearColor = new BABYLON.Color4(0, 0, 0, 0);

    // Lumière ambiante + directionnelle pour donner du relief à la créature
    const hemiLight = new BABYLON.HemisphericLight("hemiLight", new BABYLON.Vector3(0, 1, 0), newScene);
    hemiLight.intensity = 0.85;

    const dirLight = new BABYLON.DirectionalLight("dirLight", new BABYLON.Vector3(-1, -2, -1), newScene);
    dirLight.intensity = 0.6;

    camera = new BABYLON.FreeCamera("arCamera", new BABYLON.Vector3(0, 0, 0), newScene);

    // Création du modèle 3D de la créature (assemblage procédural animé)
    buildCreatureMesh(newScene);

    // Interaction au toucher (capture de la créature)
    newScene.onPointerDown = (evt, pickResult) => {
        if (!state.started || !state.isTargetVisibleInAR) return;
        if (pickResult.hit && pickResult.pickedMesh && pickResult.pickedMesh.isCreaturePart) {
            captureCurrentTarget();
        }
    };

    return newScene;
}

/**
 * Construit un modèle 3D stylisé (noyau cristallin + anneau orbital)
 */
function buildCreatureMesh(targetScene) {
    creatureRoot = new BABYLON.TransformNode("creatureRoot", targetScene);
    creatureRoot.setEnabled(false); // Caché tant que le joueur n'est pas à portée

    // Noyau central (octaèdre / cristal)
    creatureCore = BABYLON.MeshBuilder.CreatePolyhedron(
        "creatureCore",
        { type: 1, size: 0.75 },
        targetScene
    );
    creatureCore.parent = creatureRoot;
    creatureCore.isCreaturePart = true;

    const coreMat = new BABYLON.StandardMaterial("coreMat", targetScene);
    coreMat.emissiveColor = new BABYLON.Color3(0.2, 0.2, 0.2);
    creatureCore.material = coreMat;

    // Anneau énergétique autour de la créature
    creatureRing = BABYLON.MeshBuilder.CreateTorus(
        "creatureRing",
        { diameter: 2.1, thickness: 0.12, tessellation: 32 },
        targetScene
    );
    creatureRing.parent = creatureRoot;
    creatureRing.rotation.x = Math.PI / 4;
    creatureRing.isCreaturePart = true;

    const ringMat = new BABYLON.StandardMaterial("ringMat", targetScene);
    creatureRing.material = ringMat;
}

/**
 * Met à jour l'apparence et la position 3D de la créature dans la scène
 */
function updateCreatureInScene() {
    const currentStep = state.questSteps[state.currentStepIndex];
    if (!currentStep || state.currentDistanceToTarget === null) {
        creatureRoot.setEnabled(false);
        state.isTargetVisibleInAR = false;
        return;
    }

    // Vérifie si le joueur est entré dans le rayon d'apparition
    if (state.currentDistanceToTarget <= currentStep.spawnRadius) {
        if (!state.isTargetVisibleInAR && navigator.vibrate) {
            navigator.vibrate([120, 60, 120]); // Vibration à l'apparition
        }
        state.isTargetVisibleInAR = true;
        creatureRoot.setEnabled(true);

        // Applique les couleurs de l'étape actuelle
        creatureCore.material.diffuseColor = currentStep.color;
        creatureCore.material.emissiveColor = currentStep.color.scale(0.45);
        creatureRing.material.diffuseColor = currentStep.accentColor;
        creatureRing.material.emissiveColor = currentStep.accentColor.scale(0.6);

        // Distance visuelle bornée entre 4m et 14m pour rester bien visible à l'écran
        const visualDist = Math.max(4, Math.min(14, state.currentDistanceToTarget));
        const bearingRad = toRad(state.currentBearingToTarget);

        // Dans Babylon.js (repère main gauche) : Nord = +Z, Est = +X
        creatureRoot.position.x = Math.sin(bearingRad) * visualDist;
        creatureRoot.position.z = Math.cos(bearingRad) * visualDist;
    } else {
        state.isTargetVisibleInAR = false;
        creatureRoot.setEnabled(false);
    }
}

// ============================================================================
// CAPTEURS : CAMÉRA AR, BOUSSOLE & GPS
// ============================================================================
function setCameraStatus(message, canRetry = false) {
    ui.cameraStatus.textContent = message;
    ui.cameraStatus.hidden = message === "";
    ui.btnRetryCamera.hidden = !canRetry;
}

async function getCameraStream() {
    try {
        return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false
        });
    } catch (error) {
        if (error.name !== "NotFoundError" && error.name !== "OverconstrainedError") throw error;
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
}

async function setupARBackground() {
    if (!window.isSecureContext) {
        setCameraStatus("Caméra indisponible en HTTP. Ouvrez cette page en HTTPS.");
        return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus("Caméra non disponible dans ce navigateur. Essayez dans Chrome ou Safari.");
        return;
    }

    setCameraStatus("Activation de la caméra…");
    let stream;
    try {
        stream = await getCameraStream();
        ui.cameraFeed.muted = true;
        ui.cameraFeed.srcObject = stream;
        await ui.cameraFeed.play();
        setCameraStatus("");
    } catch (error) {
        ui.cameraFeed.srcObject = null;
        stream?.getTracks().forEach(track => track.stop());

        let message = "Caméra indisponible. Réessayez.";
        if (stream) {
            message = "Le flux vidéo n’a pas pu démarrer. Réessayez.";
        } else if (error.name === "NotAllowedError" || error.name === "SecurityError") {
            message = "Autorisez la caméra pour ce site et vérifiez que le navigateur y a accès dans les réglages du téléphone.";
        } else if (error.name === "NotReadableError" || error.name === "AbortError") {
            message = "La caméra ne répond pas. Fermez les autres applications qui l’utilisent, puis réessayez.";
        } else if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
            message = "Aucune caméra compatible n’a été trouvée.";
        }
        setCameraStatus(message, true);
    }
}

async function setupOrientationListener() {
    // Gestion spécifique pour iOS 13+ (Safari)
    if (
        typeof DeviceOrientationEvent !== "undefined" &&
        typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
        try {
            const permission = await DeviceOrientationEvent.requestPermission();
            if (permission !== "granted") {
                ui.sensorDebug.textContent = "Permission boussole refusée.";
                return;
            }
        } catch (e) {
            console.warn("Erreur permission orientation:", e);
        }
    }

    const handleOrientation = (event) => {
        let heading = null;

        // iOS fournit webkitCompassHeading (0 = Nord, sens horaire)
        if (typeof event.webkitCompassHeading === "number") {
            heading = event.webkitCompassHeading;
        } else if (event.alpha !== null) {
            // Android / Standard : event.alpha est anti-horaire
            const screenAngle = (screen.orientation && screen.orientation.angle) || 0;
            heading = (360 - event.alpha + screenAngle) % 360;
        }

        if (heading !== null) {
            state.targetAngleY = heading;
            updateTurnIndicators(heading);
            updateTelemetryUI(heading);
        }
    };

    // Privilégie l'orientation absolue (magnétique) si disponible
    if ("ondeviceorientationabsolute" in window) {
        window.addEventListener("deviceorientationabsolute", handleOrientation, true);
    } else {
        window.addEventListener("deviceorientation", handleOrientation, true);
    }
}

function setupGeolocation() {
    if (!("geolocation" in navigator)) {
        ui.distanceStatus.textContent = "GPS non supporté par ce navigateur.";
        return;
    }

    navigator.geolocation.watchPosition(
        (pos) => {
            state.userLat = pos.coords.latitude;
            state.userLon = pos.coords.longitude;
            state.gpsAccuracy = Math.round(pos.coords.accuracy);

            // Au tout premier fix GPS, on génère les coordonnées réelles des étapes autour du joueur
            if (state.questSteps.length === 0) {
                state.questSteps = createQuestSteps(state.userLat, state.userLon);
            }

            recalculateTargetPosition();
        },
        (err) => {
            ui.distanceStatus.textContent = "En attente du signal GPS...";
            console.warn("Erreur GPS:", err.message);
        },
        {
            enableHighAccuracy: true,
            maximumAge: 2000,
            timeout: 10000
        }
    );
}

// ============================================================================
// LOGIQUE DE QUÊTE & INTERFACE UTILISATEUR
// ============================================================================
function recalculateTargetPosition() {
    const currentStep = state.questSteps[state.currentStepIndex];
    if (!currentStep || state.userLat === null) return;

    state.currentDistanceToTarget = getDistanceMeters(
        state.userLat,
        state.userLon,
        currentStep.lat,
        currentStep.lon
    );

    state.currentBearingToTarget = getBearingDegrees(
        state.userLat,
        state.userLon,
        currentStep.lat,
        currentStep.lon
    );

    updateCreatureInScene();
    updateQuestUI();
    updateTelemetryUI(state.targetAngleY);
}

function captureCurrentTarget() {
    const currentStep = state.questSteps[state.currentStepIndex];
    if (!currentStep) return;

    if (navigator.vibrate) navigator.vibrate([100, 50, 250]);

    // Sauvegarde de la capture
    if (!state.capturedIds.includes(currentStep.id)) {
        state.capturedIds.push(currentStep.id);
        localStorage.setItem("ar_quest_captured", JSON.stringify(state.capturedIds));
    }

    showToast(`✨ ${currentStep.name.split(".")[1].trim()} capturé !`);

    // Passage à l'étape suivante
    state.currentStepIndex++;
    state.isTargetVisibleInAR = false;
    creatureRoot.setEnabled(false);

    if (state.currentStepIndex >= state.questSteps.length) {
        ui.questTitle.textContent = "Quête terminée !";
        ui.questHint.textContent = "Vous avez capturé toutes les créatures de la zone.";
        ui.distanceStatus.textContent = "Mission accomplie 🏆";
        ui.turnLeft.style.display = "none";
        ui.turnRight.style.display = "none";
        updateQuestUI();
    } else {
        recalculateTargetPosition();
    }
}

function updateQuestUI() {
    ui.scoreBadge.textContent = `${state.currentStepIndex} / ${QUEST_TEMPLATES.length}`;
    const currentStep = state.questSteps[state.currentStepIndex];
    if (!currentStep) return;

    ui.questTitle.textContent = currentStep.name;
    ui.questHint.textContent = state.isTargetVisibleInAR
        ? "🎯 Créature en vue ! Touchez-la pour la capturer."
        : currentStep.hint;
}

function updateTelemetryUI(currentHeading) {
    const accText = state.gpsAccuracy !== null ? `±${state.gpsAccuracy}m` : "--";
    ui.sensorDebug.textContent = `Cap: ${Math.round(currentHeading)}° | GPS: ${accText}`;

    if (state.currentDistanceToTarget !== null && state.currentStepIndex < QUEST_TEMPLATES.length) {
        const dist = Math.round(state.currentDistanceToTarget);
        const dir = Math.round(state.currentBearingToTarget);
        if (state.isTargetVisibleInAR) {
            ui.distanceStatus.style.color = "#fbbf24";
            ui.distanceStatus.textContent = `Cible à portée (${dist} m) — Cherchez autour de vous !`;
        } else {
            ui.distanceStatus.style.color = "#4ade80";
            ui.distanceStatus.textContent = `Distance : ${dist} m (Cap cible : ${dir}°)`;
        }
    }
}

/**
 * Affiche une flèche à gauche ou à droite si la cible est hors du champ de vision
 */
function updateTurnIndicators(currentHeading) {
    if (!state.isTargetVisibleInAR || state.currentBearingToTarget === null) {
        ui.turnLeft.style.display = "none";
        ui.turnRight.style.display = "none";
        return;
    }

    // Différence angulaire signée entre -180° et +180°
    let diff = ((state.currentBearingToTarget - currentHeading + 540) % 360) - 180;

    if (diff < -35) {
        ui.turnLeft.style.display = "block";
        ui.turnRight.style.display = "none";
    } else if (diff > 35) {
        ui.turnLeft.style.display = "none";
        ui.turnRight.style.display = "block";
    } else {
        // La cible est droit devant dans le champ de la caméra
        ui.turnLeft.style.display = "none";
        ui.turnRight.style.display = "none";
    }
}

function showToast(message) {
    ui.toast.textContent = message;
    ui.toast.style.display = "block";
    setTimeout(() => {
        ui.toast.style.display = "none";
    }, 2600);
}

// ============================================================================
// DÉMARRAGE & BOUCLE DE RENDU
// ============================================================================
scene = createScene();

ui.btnStart.addEventListener("click", () => {
    state.started = true;
    ui.startScreen.style.display = "none";

    setupARBackground();
    setupOrientationListener();
    setupGeolocation();
});
ui.btnRetryCamera.addEventListener("click", setupARBackground);

let animTime = 0;
engine.runRenderLoop(() => {
    animTime += 0.04;

    // Lissage fluide de la rotation horizontale de la caméra
    let delta = state.targetAngleY - state.smoothedAngleY;
    if (Math.abs(delta) > 180) {
        delta -= Math.sign(delta) * 360;
    }
    state.smoothedAngleY += delta * 0.08;
    camera.rotation.y = toRad(state.smoothedAngleY);

    // Animation vivante de la créature (flottement + rotation)
    if (creatureRoot && creatureRoot.isEnabled()) {
        creatureRoot.position.y = Math.sin(animTime) * 0.25;
        creatureCore.rotation.y += 0.02;
        creatureRing.rotation.z -= 0.03;
    }

    scene.render();
});

window.addEventListener("resize", () => {
    engine.resize();
});
