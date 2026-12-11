const VISION_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FRAME_INTERVAL = 1000 / 30;

function abortError() {
    return new DOMException("Activation de la caméra annulée.", "AbortError");
}

// Une demande native peut aboutir après l'annulation. Dans ce cas, on libère
// immédiatement le flux ou le détecteur tardif, sans toucher à la caméra suivante.
function untilAbort(task, signal, disposeLateResult) {
    if (!signal) return task;

    return new Promise((resolve, reject) => {
        const abort = () => reject(abortError());
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();

        Promise.resolve(task).then(result => {
            signal.removeEventListener("abort", abort);
            if (signal.aborted) {
                disposeLateResult?.(result);
                abort();
            } else {
                resolve(result);
            }
        }, error => {
            signal.removeEventListener("abort", abort);
            reject(error);
        });
    });
}

function stopStream(stream) {
    for (const track of stream.getTracks()) track.stop();
}

async function requestCamera(signal) {
    try {
        return await untilAbort(navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                facingMode: { ideal: "user" },
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 30 }
            }
        }), signal, stopStream);
    } catch (error) {
        if (signal?.aborted) throw abortError();
        const messages = {
            NotAllowedError: "Accès à la caméra refusé. Autorise-le dans les réglages du site, puis réessaie.",
            SecurityError: "L’accès à la caméra est bloqué dans ce navigateur.",
            NotFoundError: "Aucune caméra détectée. Branche ou active une webcam, puis réessaie.",
            NotReadableError: "Impossible de lire la caméra. Ferme les autres applications qui l’utilisent, puis réessaie.",
            AbortError: "La caméra n’a pas pu démarrer. Ferme les autres applications vidéo, puis réessaie.",
        };
        throw new Error(messages[error.name] ?? "Impossible d’activer la caméra dans ce navigateur.", { cause: error });
    }
}

async function createLandmarker(signal) {
    const { FilesetResolver, HandLandmarker } = await untilAbort(
        import(`${VISION_BASE}/vision_bundle.mjs`), signal
    );
    const files = await untilAbort(FilesetResolver.forVisionTasks(`${VISION_BASE}/wasm`), signal);

    const create = delegate => untilAbort(HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "VIDEO",
        numHands: 2,
    }), signal, detector => detector.close());

    try {
        return await create("GPU");
    } catch (error) {
        if (signal?.aborted) throw abortError();
        return create("CPU");
    }
}

export async function openHandInput(video, { signal, onProgress } = {}) {
    if (signal?.aborted) throw abortError();
    if (!window.isSecureContext) {
        throw new Error("La webcam nécessite une page en HTTPS ou sur localhost.");
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("La webcam n’est pas accessible dans ce navigateur.");
    }

    let stream;
    let detector;
    let closed = false;
    let lastTimestamp = -Infinity;
    let lastVideoTime = -1;

    function close() {
        // Des ressources peuvent encore arriver entre la résolution d'une
        // promesse et la reprise de son await. On les libère à chaque passage.
        closed = true;
        signal?.removeEventListener("abort", close);
        if (stream) {
            stopStream(stream);
            if (video.srcObject === stream) {
                video.pause();
                video.srcObject = null;
            }
            stream = undefined;
        }
        if (detector) {
            const activeDetector = detector;
            detector = undefined;
            activeDetector.close();
        }
    }

    signal?.addEventListener("abort", close, { once: true });
    try {
        onProgress?.("Autorisation de la caméra…");
        stream = await requestCamera(signal);
        if (signal?.aborted) throw abortError();

        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        try {
            await untilAbort(video.play(), signal);
        } catch (error) {
            if (signal?.aborted) throw abortError();
            throw new Error("Impossible de démarrer la vidéo. Réessaie d’activer la caméra.", { cause: error });
        }
        if (signal?.aborted) throw abortError();

        onProgress?.("Chargement de la détection des mains…");
        try {
            detector = await createLandmarker(signal);
        } catch (error) {
            if (signal?.aborted) throw abortError();
            throw new Error("Impossible de charger la détection des mains. Vérifie ta connexion et réessaie.", { cause: error });
        }
        if (signal?.aborted) throw abortError();
    } catch (error) {
        close();
        throw error;
    }

    function read(timestamp = performance.now()) {
        if (closed) return null;
        if (!stream.getVideoTracks().some(track => track.readyState === "live")) {
            close();
            throw new Error("Le flux de la caméra a été interrompu. Réactive-la pour reprendre.");
        }
        if (video.readyState < 2 || !video.videoWidth || video.paused
            || video.currentTime === lastVideoTime || timestamp - lastTimestamp < FRAME_INTERVAL) {
            return null;
        }
        lastTimestamp = timestamp;
        lastVideoTime = video.currentTime;

        try {
            const result = detector.detectForVideo(video, timestamp);
            return result.landmarks.map((landmarks, index) => ({
                landmarks: landmarks.map(({ x, y, z }) => ({ x: 1 - x, y, z })),
                handedness: (result.handedness ?? result.handednesses)?.[index]?.[0]?.categoryName,
            }));
        } catch (error) {
            close();
            throw new Error("La détection des mains s’est interrompue. Réactive la caméra pour reprendre.", { cause: error });
        }
    }

    return { read, close };
}
