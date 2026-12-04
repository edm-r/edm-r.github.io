import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const earthRadius = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// 1. Chargement de la texture de la Terre
const textureLoader = new THREE.TextureLoader();
const earthTexture = textureLoader.load('../ressources/images/earth.jpg', render);
earthTexture.colorSpace = THREE.SRGBColorSpace; // Assure un rendu fidèle des couleurs

// 2. Création de la sphère de rayon 1 (rayon, segments largeur, segments hauteur)
const geometry = new THREE.SphereGeometry(earthRadius, 64, 64);
const material = new THREE.MeshBasicMaterial({ map: earthTexture });
const earth = new THREE.Mesh(geometry, material);
scene.add(earth);

const countryFlags = new THREE.Group();
const flagRadius = 1.03 * earthRadius;
const localCameraPosition = new THREE.Vector3();
earth.add(countryFlags);

camera.position.z = 3;

// Orbite à gauche, zoom à la molette, panoramique à droite.
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.enablePan = true;
controls.autoRotate = false;
controls.minDistance = 1.5 * earthRadius;
controls.maxDistance = 8 * earthRadius;
controls.addEventListener('change', render);

// Le nord est sur +Y, Greenwich sur +X et les longitudes est vont vers −Z.
export function latLonToCartesian(latitude, longitude, radius = earthRadius) {
    const lat = THREE.MathUtils.degToRad(latitude);
    const lon = THREE.MathUtils.degToRad(longitude);
    const parallelRadius = radius * Math.cos(lat);

    return new THREE.Vector3(
        parallelRadius * Math.cos(lon),
        radius * Math.sin(lat),
        -parallelRadius * Math.sin(lon),
    );
}

async function addCountryFlag({ code, name, latitude, longitude }) {
    const url = new URL(`./data/flags/${code.toLowerCase()}.png`, import.meta.url);
    const texture = await textureLoader.loadAsync(url.href);
    texture.colorSpace = THREE.SRGBColorSpace;

    // Un sprite reste face à la caméra quand on tourne autour du globe.
    const flag = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
    }));
    const height = 0.1 * earthRadius;
    flag.scale.set(height * texture.image.width / texture.image.height, height, 1);
    flag.name = name;
    flag.position.copy(latLonToCartesian(latitude, longitude, flagRadius));
    countryFlags.add(flag);
    render();
}

async function showCountryFlags() {
    const status = document.querySelector('#country-status');

    try {
        const response = await fetch(new URL('./data/countries.json', import.meta.url));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { countries } = await response.json();
        const results = await Promise.allSettled(countries.map(addCountryFlag));
        const loaded = results.filter(({ status }) => status === 'fulfilled').length;

        if (loaded === 0) {
            status.textContent = 'Drapeaux indisponibles.';
        } else if (loaded === countries.length) {
            status.textContent = `${loaded} drapeaux chargés sur le globe.`;
        } else {
            status.textContent = `Chargement partiel des drapeaux (${loaded}/${countries.length}).`;
        }
    } catch (error) {
        console.error('Impossible de charger les données des pays', error);
        status.textContent = 'Drapeaux indisponibles.';
    }
}

// Les matériaux du modèle glTF nécessitent un éclairage.
scene.add(new THREE.HemisphereLight(0xffffff, 0x69697a, 2));
const sunlight = new THREE.DirectionalLight(0xffffff, 2);
sunlight.position.set(3, 4, 5);
scene.add(sunlight);

async function loadMarker() {
    const { scene: model } = await new GLTFLoader().loadAsync('../ressources/models/marker.glb');
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 0.24 * earthRadius / (bounds.max.y - bounds.min.y);

    // L’origine du groupe correspond à la pointe posée à la surface du globe.
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);

    const pin = new THREE.Group();
    pin.add(model);
    earth.add(pin);
    return pin;
}

function placeMarker(marker, latitude, longitude) {
    marker.position.copy(latLonToCartesian(latitude, longitude));
    const normal = marker.position.clone().normalize();
    // À 90° vers le sud, le vecteur est tangent au globe le long du méridien.
    const south = latLonToCartesian(latitude - 90, longitude, 1);
    const right = new THREE.Vector3().crossVectors(normal, south);
    marker.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, south));

    // Montre le marqueur de biais pour que sa silhouette reste visible.
    earth.rotation.x = THREE.MathUtils.degToRad(latitude - 27);
    earth.rotation.y = -Math.atan2(normal.x, normal.z);
}

const positionStatus = document.querySelector('#position-status');

function showCurrentPosition() {
    if (!window.isSecureContext || !navigator.geolocation) {
        positionStatus.textContent = 'La localisation nécessite un navigateur compatible et une page ouverte en HTTPS ou sur localhost.';
        return;
    }

    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        positionStatus.textContent = 'Chargement du marqueur 3D…';
        try {
            const marker = await loadMarker();
            placeMarker(marker, coords.latitude, coords.longitude);
            render();
            positionStatus.textContent = 'Votre position est indiquée par le marqueur sur le globe.';
        } catch (error) {
            console.error('Échec du chargement du marqueur 3D', error);
            positionStatus.textContent = 'Impossible de charger le marqueur 3D. Rechargez la page pour réessayer.';
        }
    }, ({ code }) => {
        positionStatus.textContent = {
            1: 'Localisation refusée. Autorisez-la dans votre navigateur, puis rechargez la page.',
            2: 'Votre position est indisponible. Rechargez la page pour réessayer.',
            3: 'La recherche a pris trop de temps. Rechargez la page pour réessayer.',
        }[code] ?? 'Impossible de déterminer votre position.';
    }, { timeout: 10000 });
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    render();
});

function render() {
    if (countryFlags.children.length > 0) {
        countryFlags.worldToLocal(camera.getWorldPosition(localCameraPosition));
        // Masque les drapeaux dont le point au sol est derrière l’horizon.
        for (const flag of countryFlags.children) {
            flag.visible = flag.position.dot(localCameraPosition) > earthRadius * flagRadius;
        }
    }

    renderer.render(scene, camera);
}

function animate() {
    // L’inertie continue après le glisser. Un changement de vue déclenche le rendu.
    controls.update();
}

renderer.setAnimationLoop(animate);
render();
showCurrentPosition();
showCountryFlags();
