import { CYMATICS_CORE_GLSL } from './cymaticsCore';

export const CYMATICS_VERTEX_SHADER = `
${CYMATICS_CORE_GLSL}

// Simulation & Modal Wave Uniforms
uniform float uTime;
uniform vec4 uDrivePhases;
uniform vec3 uModes;                    // (n, m, l) modal wave numbers
uniform int uChamberType;              // 0 = Cube, 1 = Cylinder, 2 = Sphere
uniform float uFundamentalFreq;        // Resonant driving frequency (Hz)
uniform float uAcousticPressure;       // Acoustic intensity / driving pressure
uniform float uHarmonicMultiplier;
uniform vec4 uBandEnergies;            // x=SubBass, y=Bass, z=LowMid, w=Mid
uniform vec2 uHighEnergies;            // x=HighMid, y=High

// Varyings to Fragment Shader
varying vec3 vWorldNormal;
varying vec3 vViewPosition;
varying vec3 vLocalPosition;
varying float vDisplacement;

float evalDropletModalDisplacement(vec3 p) {
    float r = length(p);
    if (r < 1e-5) return 0.0;
    vec3 n = p / r;
    float x = n.x, y = n.y, z = n.z;
    float x2 = x * x, y2 = y * y, z2 = z * z;

    float theta = acos(clamp(z, -1.0, 1.0));
    float phi = (y < 0.0 ? -1.0 : 1.0) * acos(clamp(x / max(length(n.xy), 0.00001), -1.0, 1.0));

    float nMode = max(1.0, uModes.x);
    float mMode = max(1.0, uModes.y);
    float lMode = max(1.0, uModes.z);

    // Audio energy factors
    float subBass = uBandEnergies.x;
    float bass = uBandEnergies.y;
    float lowMid = uBandEnergies.z;
    float mid = uBandEnergies.w;
    float highMid = uHighEnergies.x;
    float high = uHighEnergies.y;

    // 1. L0 Monopole Breathing Mode (Volumetric Radial Pulsation)
    float Y00 = 0.28209479;
    float amp0 = (0.16 / (1.0 + 0.08 * nMode)) * (0.8 + subBass * 2.2);
    float dispL0 = amp0 * Y00 * sin(uDrivePhases.x);

    // 2. L1 Dipole Mode (Acoustic Radiation Levitation Axis Wobble)
    float Y10 = 0.48860251 * z;
    float Y11 = 0.48860251 * x;
    float amp1 = 0.09 * clamp(nMode / 2.5, 0.5, 2.0) * (0.6 + bass * 1.5);
    float dispL1 = amp1 * (Y10 * cos(uTime * 3.2) + Y11 * sin(uTime * 2.8));

    // 3. L2 Quadrupole Spheroidal Shear Mode (Prolate-Oblate Squash & Stretch)
    float Y20 = 0.31539157 * (3.0 * z2 - 1.0);
    float Y22 = 0.54627422 * (x2 - y2);
    float amp2 = 0.24 * clamp(mMode / 1.8, 0.6, 2.5) * (0.7 + bass * 2.4 + subBass * 1.8);
    float dispL2 = amp2 * (Y20 * cos(uDrivePhases.y) + Y22 * sin(uDrivePhases.z));

    // 4. L3 Octupole Multi-Lobed Resonance (Tetrahedral & Clover Lobes)
    float Y30 = 0.37317633 * z * (5.0 * z2 - 3.0);
    float Y32 = 1.44530572 * z * (x2 - y2);
    float Y33 = 0.59004359 * x * (x2 - 3.0 * y2);
    float amp3 = 0.18 * clamp(lMode / 1.8, 0.5, 2.2) * (0.6 + lowMid * 2.2 + mid * 1.6);
    float dispL3 = amp3 * (Y30 * sin(uTime * 4.2) + Y32 * angularMode(phi, lMode, uTime * 3.6) + Y33 * sin(uTime * 3.2 + phi * 2.0));

    // 5. L4 Star Lobes / Faraday Polygonal Waves (5-Point / 8-Point Star Droplet)
    float Y40 = 0.10578555 * (35.0 * z2 * z2 - 30.0 * z2 + 3.0);
    float Y44 = 0.59004359 * (x2 * (x2 - 3.0 * y2) - y2 * (3.0 * x2 - y2));
    float amp4 = 0.16 * clamp((nMode + mMode) / 3.5, 0.4, 2.2) * (0.6 + mid * 2.0 + highMid * 1.8);
    float dispL4 = amp4 * (Y40 * 0.35 + Y44 * angularMode(phi, mMode, -uTime * 2.5));

    // 6. Radial Spherical Bessel Standing Wave Harmonics (Capillary Wave Ripple Skin)
    float k = PI * sqrt(nMode * nMode + mMode * mMode + lMode * lMode) * 0.75;
    float j0 = sphericalBessel_j0(k * r);
    float j2 = sphericalBessel_j2(k * r * 1.5);
    float dispBessel = (j0 * 0.12 + j2 * 0.09) * (x2 + y2) * angularMode(phi, mMode + 1.0, uDrivePhases.w - HALF_PI) * (0.7 + highMid * 2.2 + high * 2.5);

    // 7. Chamber Boundary & Multi-Frequency Harmonic Eigenstates
    float dispGeom = 0.0;
    if (uChamberType == 0) {
        dispGeom = cos(nMode * PI * x * 0.9) * cos(mMode * PI * y * 0.9) * cos(lMode * PI * z * 0.9) * 0.10;
    } else if (uChamberType == 1) {
        dispGeom = sin(theta) * angularMode(phi, mMode, 0.0) * cos(lMode * PI * z * 0.9) * 0.10;
    } else {
        dispGeom = angularMode(phi, mMode, 0.0) * sin(theta) * cos((lMode - 1.0) * theta) * 0.10;
    }
    dispGeom *= (0.8 + bass * 1.5);

    float totalDisp = (dispL0 + dispL1 + dispL2 + dispL3 + dispL4 + dispBessel + dispGeom);
    // A soft limit keeps loud transients from folding the surface through its centre.
    return 0.68 * tanh(totalDisp * uAcousticPressure * uHarmonicMultiplier / 0.68);
}

void main() {
    vec3 basePos = position;
    float r = length(basePos);
    vec3 n = r > 1e-5 ? basePos / r : vec3(0.0, 1.0, 0.0);
    vLocalPosition = basePos;

    // Evaluate exact cymatics fluid modal deformation
    float disp = evalDropletModalDisplacement(basePos);
    vDisplacement = disp;

    // Singularity-Free Orthonormal Tangent Frame (Frisvad / Duff formulation)
    vec3 tX, tY;
    buildOrthonormalBasis(n, tX, tY);

    float eps = 0.008;
    vec3 pX = basePos + tX * eps;
    vec3 pY = basePos + tY * eps;

    float dispX = evalDropletModalDisplacement(pX);
    float dispY = evalDropletModalDisplacement(pY);

    vec3 pDisplaced = basePos + n * disp;
    vec3 pXDisplaced = pX + (length(pX) > 1e-5 ? normalize(pX) : vec3(0.0, 1.0, 0.0)) * dispX;
    vec3 pYDisplaced = pY + (length(pY) > 1e-5 ? normalize(pY) : vec3(0.0, 1.0, 0.0)) * dispY;

    vec3 calcNormal = normalize(cross(pXDisplaced - pDisplaced, pYDisplaced - pDisplaced));

    vWorldNormal = normalize(normalMatrix * calcNormal);

    vec4 mvPosition = modelViewMatrix * vec4(pDisplaced, 1.0);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
}
`;
export const CYMATICS_FRAGMENT_SHADER = `
uniform vec3 uCoreGlow;
uniform vec3 uAccent;
uniform vec4 uBandEnergies;
varying vec3 vWorldNormal;
varying vec3 vViewPosition;
varying vec3 vLocalPosition;
varying float vDisplacement;

void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewPosition);
    vec3 P = normalize(vLocalPosition);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - facing, 2.2);
    float energy = clamp(dot(uBandEnergies, vec4(0.6, 0.45, 0.3, 0.25)), 0.0, 1.0);

    // A topographic map of the actual deformation, filtered in screen space.
    float height = vDisplacement * 33.0 + P.y * 4.0 + 1.1 * P.x * P.z;
    float spacing = max(0.001, fwidth(height));
    float distanceToLine = abs(fract(height + 0.5) - 0.5);
    float ink = 1.0 - smoothstep(0.0, max(0.036, spacing * 1.05), distanceToLine);
    ink *= 1.0 - smoothstep(0.25, 0.65, spacing);
    float band = 0.5 + 0.5 * cos(height * 1.57);
    vec3 tint = mix(uCoreGlow, uAccent, smoothstep(-0.9, 0.85, N.y - 0.6 * N.x + 1.7 * vDisplacement));

    // Long reflections reveal the curvature even against a dense particle cloud.
    vec3 R = reflect(-V, N);
    float strip = exp(-90.0 * pow(abs(R.y - 0.56 - 0.18 * R.x), 2.0));
    float lower = exp(-320.0 * pow(abs(R.y + 0.68 + 0.12 * R.x), 2.0));
    float specular = pow(max(dot(R, normalize(vec3(-0.55, 0.7, 0.35))), 0.0), 60.0);
    vec3 light = mix(uCoreGlow * 0.018, tint * 0.19, 0.22 + 0.78 * band);
    light += tint * (0.06 + 0.18 * energy + ink * (0.42 + 0.56 * band));
    light += (tint + vec3(0.10)) * (0.29 * strip + 0.21 * lower + 2.1 * fresnel);
    light += vec3(1.4 * specular + 0.13 * ink * band);
    gl_FragColor = vec4(light, min(0.98, 0.86 + 0.12 * fresnel));
}
`;
