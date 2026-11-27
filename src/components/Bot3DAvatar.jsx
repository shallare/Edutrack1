import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { getTheme } from '../utils/theme';
import { getMascotById, DEFAULT_MASCOT_ID } from '../config/mascots';

/**
 * Bot3DAvatar — Version compacte de la mascotte 3D pour le header MAHOU
 * Supporte plusieurs mascottes configurables via src/config/mascots.js
 *
 * @param {string} mascotId - ID de la mascotte (défaut: 'default-robot')
 * @param {number} size - Taille en pixels (défaut: 42)
 * @param {boolean} talking - Si la mascotte parle (animation speak)
 * @param {string} className - Classes CSS additionnelles
 */
function Bot3DAvatar({ mascotId = DEFAULT_MASCOT_ID, size = 42, talking = false, className = '' }) {
    const mascot = useMemo(() => getMascotById(mascotId), [mascotId]);
    const MODEL_URL = process.env.PUBLIC_URL + mascot.modelPath;

    const [theme, setTheme] = useState(getTheme());
    const [failed, setFailed] = useState(false);
    const viewerRef = useRef(null);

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

    // Animation speak/idle
    useEffect(() => {
        const v = viewerRef.current;
        if (!v) return;
        v.setAttribute('animation-name', talking ? mascot.animations.speak : mascot.animations.idle);
    }, [talking, mascot.animations.speak, mascot.animations.idle]);

    // Fallback SVG si WebGL indisponible
    if (failed) {
        return (
            <div
                className={`bot3d-avatar-fallback ${className}`}
                style={{
                    width: size,
                    height: size,
                    borderRadius: size * 0.3,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'linear-gradient(135deg, var(--primary), var(--accent))',
                    fontWeight: 800,
                    fontSize: size * 0.35,
                    color: '#fff',
                }}
                aria-hidden="true"
                title={mascot.name}
            >
                {mascot.name.charAt(0).toUpperCase()}
            </div>
        );
    }

    return (
        <model-viewer
            ref={(el) => {
                if (el && !viewerRef.current) {
                    viewerRef.current = el;
                    el.addEventListener('load', () => applyTheme(el, theme));
                    el.addEventListener('error', () => setFailed(true));
                    if (!window.customElements.get('model-viewer')) {
                        setTimeout(() => {
                            if (!window.customElements.get('model-viewer')) setFailed(true);
                        }, 3000);
                    }
                }
            }}
            src={MODEL_URL}
            alt={`${mascot.name}, assistant IA 3D`}
            autoplay
            animation-name={talking ? mascot.animations.speak : mascot.animations.idle}
            camera-orbit={mascot.cameraOrbit}
            camera-controls
            disable-zoom
            disable-pan
            disable-tap
            interaction-prompt="none"
            shadow-intensity="1.2"
            shadow-softness="0.8"
            exposure="1.1"
            style={{
                width: size * (mascot.scale * 1.3),
                height: size * (mascot.scale * 1.15),
                flexShrink: 0,
                background: 'transparent',
            }}
            className={`bot3d-avatar-model ${className}`}
            aria-hidden="true"
        />
    );
}

export default Bot3DAvatar;