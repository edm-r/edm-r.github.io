// Coordinates arrive mirrored from the video pipeline (x right, y down, z away).
const PINCH_CLOSE = 0.30;
const PINCH_RELEASE = 0.46;
const PALM_HOLD_MS = 130;
const PALM_REARM_MS = 100;
const SHOCK_COOLDOWN_MS = 750;
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const length = ({ x, y, z }) => Math.hypot(x, y, z);
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const multiply = (point, factor) => ({ x: point.x * factor, y: point.y * factor, z: point.z * factor });
const distance = (a, b) => length(subtract(a, b));
const screenDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x
});

function average(points) {
    const sum = { x: 0, y: 0, z: 0 };
    for (const point of points) {
        sum.x += point.x;
        sum.y += point.y;
        sum.z += point.z;
    }
    return multiply(sum, 1 / points.length);
}

function onScreen(point) {
    return { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1), z: point.z };
}

function normalize(vector) {
    const magnitude = length(vector);
    return magnitude > 1e-5 ? multiply(vector, 1 / magnitude) : null;
}

function sampleHand(hand) {
    const { landmarks, handedness } = hand ?? {};
    if (!Array.isArray(landmarks) || landmarks.length !== 21) return null;
    for (const point of landmarks) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
            return null;
        }
    }

    const wrist = landmarks[0];
    const palmSize = Math.max(distance(wrist, landmarks[9]), distance(landmarks[5], landmarks[17]));
    if (palmSize < 0.015) return null;

    const pinchRatio = distance(landmarks[4], landmarks[8]) / palmSize;
    const isOpen = pinchRatio > 0.65 && FINGERS.every(([base, middle, tip]) => {
        const [a, b, c] = [landmarks[base], landmarks[middle], landmarks[tip]];
        return distance(a, c) > 0.86 * (distance(a, b) + distance(b, c)) &&
            distance(wrist, c) > 1.2 * distance(wrist, a);
    });

    return {
        landmarks, handedness, pinchRatio, isOpen,
        palm: average([wrist, ...FINGERS.map(([base]) => landmarks[base])]),
        cursor: onScreen(average([landmarks[4], landmarks[8]]))
    };
}

function getBasis(points) {
    // Three.js view axes: x right, y up, z toward the viewer.
    const axis = (a, b) => ({ x: a.x - b.x, y: b.y - a.y, z: b.z - a.z });
    const up = normalize(axis(points[9], points[0]));
    const across = axis(points[5], points[17]);
    const normal = up && normalize(cross(across, up));
    return normal ? [cross(up, normal), up, normal] : null;
}

function rotationBetween(before, after) {
    const skew = multiply(average(before.map((axis, index) => cross(axis, after[index]))), 3);
    const sine = length(skew) * 0.5;
    const cosine = (before.reduce((sum, axis, index) => sum + dot(axis, after[index]), 0) - 1) * 0.5;
    const angle = Math.atan2(sine, cosine);
    // Ignore jitter and discard large jumps caused by a poorly predicted frame.
    if (angle < 0.025 || angle > 0.75) return { angle, delta: null };
    return { angle, delta: multiply(skew, Math.min(angle, 0.22) / (sine * 2)) };
}

export function createGestureTracker() {
    let previous;
    let pinching;
    let pinchBlocked;
    let span;
    let rotationBase;
    let openSince;
    let closedSince;
    let shockArmed;
    let lastShock;

    function reset() {
        previous = null;
        pinching = false;
        pinchBlocked = false;
        span = null;
        rotationBase = null;
        openSince = null;
        closedSince = null;
        shockArmed = true;
        lastShock = -Infinity;
    }

    function update(hands, timestamp) {
        const samples = hands.map(sampleHand).filter(Boolean);
        const result = {
            primary: null, pinchStarted: false, pinchEnded: false, pinching: false,
            scaleFactor: 1, rotation: { x: 0, y: 0, z: 0 }, shockwave: null, mode: "idle"
        };
        const identityCost = (hand) => screenDistance(hand.palm, previous.palm) +
            (hand.handedness && previous.handedness && hand.handedness !== previous.handedness ? 0.10 : 0);
        const active = previous
            ? samples.reduce((best, hand) => !best || identityCost(hand) < identityCost(best) ? hand : best, null)
            : samples[0];
        const changed = active && previous && identityCost(active) > 0.24;
        previous = active ?? null;

        if (!active || changed || samples.length > 1) {
            result.pinchEnded = pinching;
            pinchBlocked ||= pinching || Boolean(changed) || samples.length > 1;
            pinching = false;
            rotationBase = null;
            openSince = null;
            closedSince = null;
        }

        if (!active) {
            span = null;
            return result;
        }

        result.primary = active.cursor;
        if (samples.length > 1) {
            result.mode = "scale";
            const separation = screenDistance(samples[0].palm, samples[1].palm);
            if (separation < 0.07) {
                span = null;
            } else {
                if (span !== null) result.scaleFactor = clamp(separation / span, 0.90, 1.11);
                span = separation;
            }
            return result;
        }

        span = null;
        const wasPinching = pinching;
        if (active.pinchRatio >= PINCH_RELEASE) {
            pinching = false;
            pinchBlocked = false;
        } else if (active.pinchRatio <= PINCH_CLOSE && !pinchBlocked) {
            pinching = true;
        }
        result.pinching = pinching;
        result.pinchStarted = pinching && !wasPinching;
        result.pinchEnded ||= wasPinching && !pinching;
        result.mode = pinching ? "grab" : "tracking";

        if (active.isOpen && !pinching) {
            rotationBase = null;
            closedSince = null;
            openSince ??= timestamp;
            if (shockArmed && timestamp - openSince >= PALM_HOLD_MS &&
                timestamp - lastShock >= SHOCK_COOLDOWN_MS) {
                result.shockwave = onScreen(active.palm);
                result.mode = "shockwave";
                shockArmed = false;
                lastShock = timestamp;
            }
        } else {
            openSince = null;
            closedSince ??= timestamp;
            if (timestamp - closedSince >= PALM_REARM_MS) shockArmed = true;
            if (pinching || pinchBlocked) {
                rotationBase = null;
            } else {
                const basis = getBasis(active.landmarks);
                if (!rotationBase || !basis) {
                    rotationBase = basis;
                } else {
                    const { angle, delta } = rotationBetween(rotationBase, basis);
                    if (angle >= 0.025) rotationBase = basis;
                    if (delta) {
                        result.rotation = delta;
                        result.mode = "rotate";
                    }
                }
            }
        }

        return result;
    }

    reset();
    return { update, reset };
}
