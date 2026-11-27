import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import MascotSVG from './Mascot';
import { getTheme } from '../utils/theme';
import { getMascotById, DEFAULT_MASCOT_ID } from '../config/mascots';

/**
 * Mascot3D — mascotte 3D temps réel (WebGL via <model-viewer>).
 *
 * Le modèle est un fichier .glb standard : pour utiliser VOTRE mascotte
 * créée dans Blender ou Spline, exportez-la en .glb (avec des animations
 * nommées) et ajoutez-la dans public/models/. Adaptez ANIMATIONS
 * ci-dessous aux noms de vos clips d'animation.
 *
 * Supporte plusieurs mascottes via src/config/mascots.js
 *
 * @param {string} mascotId - ID de la mascotte (défaut: 'default-robot')
 * @param {string[]} tips - Conseils à afficher en bulle
 * @param {number} size - Taille de base (défaut: 150)
 * @param {number} interval - Intervalle de rotation des conseils (défaut: 9000)
 */
function Mascot3D({ mascotId = DEFAULT_MASCOT_ID, tips = [], size = 150, interval = 9000 }) {
    const mascot = useMemo(() => getMascotById(mascotId), [mascotId]);
    const MODEL_URL = process.env.PUBLIC_URL + mascot.modelPath;

    const ANIMATIONS = mascot.animations;

    const [tipIndex, setTipIndex] = useState(0);
    const [talking, setTalking] = useState(true);
    const [failed, setFailed] = useState(false);
    const [theme, setTheme] = useState(getTheme());
    const viewerRef = useRef(null);
    const danceRef = useRef(false);

    const applyTheme = useCallback((viewer, currentTheme) => {
        const palette = mascot.palettes[currentTheme] || mascot.palettes.dark;
        const materials = viewer?.model?.materials;
        if (!materials) return;

        materials.forEach((material) => {
            const color = material.name === 'Main'
                ? palette.main
                : material.name === 'Grey'
                    ? palette.grey
                    : null;
            if (color) material.pbrMetallicRoughness.setBaseColorFactor(color);
        });
    }, [mascot.palettes]);

    useEffect(() => {
        const syncTheme = () => setTheme(getTheme());
        window.addEventListener('themechange', syncTheme);
        return () => window.removeEventListener('themechange', syncTheme);
    }, []);

    useEffect(() => {
        applyTheme(viewerRef.current, theme);
    }, [theme, applyTheme]);

    // Rotation automatique des conseils
    useEffect(() => {
        if (tips.length <= 1) {
            const t = setTimeout(() => setTalking(false), 3500);
            return () => clearTimeout(t);
        }
        const iv = setInterval(() => {
            setTipIndex(i => (i + 1) % tips.length);
            setTalking(true);
            setTimeout(() => setTalking(false), 3500);
        }, interval);
        const first = setTimeout(() => setTalking(false), 3500);
        return () => { clearInterval(iv); clearTimeout(first); };
    }, [tips.length, interval]);

    // Pilotage des animations du modèle : Wave quand elle parle, Idle sinon
    useEffect(() => {
        const v = viewerRef.current;
        if (!v || danceRef.current) return;
        v.setAttribute('animation-name', talking ? ANIMATIONS.speak : ANIMATIONS.idle);
    }, [talking, ANIMATIONS.speak, ANIMATIONS.idle]);

    const nextTip = () => {
        if (!tips.length) return;
        setTipIndex(i => (i + 1) % tips.length);
        setTalking(true);
        setTimeout(() => setTalking(false), 3500);
    };

    const easterEgg = () => {
        const v = viewerRef.current;
        if (!v) return;
        danceRef.current = true;
        v.setAttribute('animation-name', ANIMATIONS.dance);
        setTimeout(() => {
            danceRef.current = false;
            v.setAttribute('animation-name', ANIMATIONS.idle);
        }, 4500);
    };

    // WebGL indisponible ou modèle introuvable → mascotte SVG de secours
    if (failed) return <MascotSVG tips={tips} size={Math.round(size * 0.9)} interval={interval} theme={theme} />;

    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingInline: 12, flexShrink: 0 }}>
            <style>{`
                @keyframes wiicoBubbleIn3d {
                    from { opacity: 0; transform: translateY(8px) scale(0.96); }
                    to   { opacity: 1; transform: translateY(0) scale(1); }
                }
                .wiico3d-bubble { animation: wiicoBubbleIn3d 0.4s ease-out; }
                model-viewer.wiico3d {
                    --poster-color: transparent;
                    background: transparent;
                }
            `}</style>

            {/* Bulle de dialogue */}
            {tips.length > 0 && (
                <div key={tipIndex} className="wiico3d-bubble" style={{
                    position: 'relative',
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    borderRadius: 16,
                    borderBottomRightRadius: 4,
                    padding: '10px 14px',
                    maxWidth: 235,
                    fontSize: 12.5,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
                }}>
                    <span style={{ display: 'block', fontSize: 9.5, fontWeight: 800, color: 'var(--primary)', letterSpacing: 1, marginBottom: 3 }}>
                        {mascot.name.toUpperCase()} · CONSEIL
                    </span>
                    {tips[tipIndex]}
                    <div style={{
                        position: 'absolute', right: -7, bottom: 12,
                        width: 0, height: 0,
                        borderTop: '7px solid transparent',
                        borderBottom: '7px solid transparent',
                        borderLeft: '8px solid var(--bg-elevated)',
                    }} />
                </div>
            )}

            {/* Modèle 3D temps réel */}
            <model-viewer
                key={mascotId}
                ref={(el) => {
                    if (el && !viewerRef.current) {
                        viewerRef.current = el;
                        el.addEventListener('load', () => applyTheme(el, theme));
                        el.addEventListener('error', () => setFailed(true));
                        // Si le composant model-viewer ne s'initialise pas (offline), fallback
                        if (!window.customElements.get('model-viewer')) {
                            setTimeout(() => {
                                if (!window.customElements.get('model-viewer')) setFailed(true);
                            }, 4000);
                        }
                    }
                }}
                class="wiico3d"
                src={MODEL_URL}
                alt={`${mascot.name}, la mascotte 3D — clique pour un autre conseil`}
                autoplay
                animation-name={talking ? ANIMATIONS.speak : ANIMATIONS.idle}
                camera-orbit={mascot.cameraOrbit}
                camera-controls
                disable-zoom
                disable-pan
                disable-tap
                interaction-prompt="none"
                shadow-intensity="1.2"
                shadow-softness="0.8"
                exposure="1.1"
                onClick={nextTip}
                onDoubleClick={easterEgg}
                style={{
                    width: size * (mascot.scale * 1.4),
                    height: size * (mascot.scale * 1.15),
                    cursor: 'pointer',
                    flexShrink: 0,
                }}
                title="Clique : un autre conseil · Double-clic : surprise"
            />
        </div>
    );
}

export default Mascot3D;