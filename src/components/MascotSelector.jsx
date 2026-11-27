import { useState, useEffect } from 'react';
import { getAllMascots, getMascotById } from '../config/mascots';
import { mascotte as mascotteApi } from '../services/api';
import Icon from './Icon';

/**
 * MascotSelector — Grille de sélection de mascottes 3D
 * Permet à l'étudiant de choisir sa mascotte préférée pour MAHOU
 *
 * @param {string} currentMascotId - ID de la mascotte actuellement sélectionnée
 * @param {function} onSelect - Callback quand une mascotte est sélectionnée
 * @param {boolean} disabled - Désactiver la sélection
 */
function MascotSelector({ currentMascotId, onSelect, disabled = false }) {
    const [mascots, setMascots] = useState([]);
    const [loading, setLoading] = useState(true);

    // Charger la liste des mascottes depuis l'API (ou config locale en fallback)
    useEffect(() => {
        const loadMascots = async () => {
            try {
                const { data } = await mascotteApi.lister();
                setMascots(data);
            } catch (err) {
                console.warn('Impossible de charger les mascottes depuis l\'API, utilisation de la config locale:', err);
                // Fallback sur la config locale
                setMascots(getAllMascots());
            } finally {
                setLoading(false);
            }
        };
        loadMascots();
    }, []);

    const handleSelect = (mascotId) => {
        if (disabled) return;
        onSelect(mascotId);
    };

    if (loading) {
        return (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 16 }}>
                {[...Array(6)].map((_, i) => (
                    <div key={i} className="mascot-card skeleton" style={{
                        padding: '16px', borderRadius: 16, background: 'var(--glass-bg-light)',
                        border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', alignItems: 'center',
                        animation: 'pulse 1.5s ease-in-out infinite'
                    }}>
                        <div style={{ width: 80, height: 80, borderRadius: 16, background: 'var(--glass-border)' }} />
                        <div style={{ marginTop: 12, height: 16, width: '60%', background: 'var(--glass-border)', borderRadius: 8 }} />
                    </div>
                ))}
                <style>{`
                    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
                `}</style>
            </div>
        );
    }

    // S'assurer que la mascotte actuelle est dans la liste
    const currentMascot = getMascotById(currentMascotId);
    const allMascots = mascots.length ? mascots : getAllMascots();
    const hasCurrentInList = allMascots.some(m => m.id === currentMascotId);
    const displayMascots = hasCurrentInList ? allMascots : [currentMascot, ...allMascots];

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 16 }}>
            {displayMascots.map((mascot) => {
                const isSelected = mascot.id === currentMascotId;
                const mascotConfig = getMascotById(mascot.id);

                return (
                    <button
                        key={mascot.id}
                        type="button"
                        onClick={() => handleSelect(mascot.id)}
                        disabled={disabled}
                        className={`mascot-card ${isSelected ? 'selected' : ''}`}
                        style={{
                            position: 'relative',
                            width: '100%',
                            boxSizing: 'border-box',
                            padding: '12px',
                            borderRadius: 16,
                            border: isSelected ? '2.5px solid var(--primary)' : 'none',
                            background: isSelected ? 'var(--primary-soft)' : 'transparent',
                            boxShadow: isSelected ? 'var(--shadow-glow-primary)' : 'none',
                            cursor: disabled ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 8,
                            transition: 'all 0.2s',
                            opacity: disabled ? 0.6 : 1,
                        }}
                        aria-pressed={isSelected}
                        aria-label={isSelected ? `${mascotConfig.name} (sélectionné)` : `Choisir ${mascotConfig.name}`}
                    >
                        {/* Badge "Actuel" ou "Nouveau" */}
                        {isSelected && (
                            <div style={{
                                position: 'absolute', top: 8, right: 8,
                                background: 'var(--primary)', color: '#fff',
                                fontSize: 10, fontWeight: 700, padding: '2px 8px',
                                borderRadius: 999, textTransform: 'uppercase', letterSpacing: 0.5
                            }}>
                                Actuel
                            </div>
                        )}
                        {mascot.featured && !isSelected && (
                            <div style={{
                                position: 'absolute', top: 8, right: 8,
                                background: 'var(--accent)', color: '#fff',
                                fontSize: 10, fontWeight: 700, padding: '2px 8px',
                                borderRadius: 999, textTransform: 'uppercase', letterSpacing: 0.5
                            }}>
                                ★ Populaire
                            </div>
                        )}

                        {/* Preview de la mascotte - modèle 3D temps réel */}
                        <div style={{
                            width: 100, height: 100, borderRadius: 16,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            overflow: 'hidden', position: 'relative',
                            border: 'none',
                            background: 'transparent',
                        }}>
                            <model-viewer
                                src={process.env.PUBLIC_URL + mascotConfig.modelPath}
                                alt={`${mascotConfig.name} preview`}
                                auto-rotate
                                camera-orbit={mascotConfig.cameraOrbit}
                                camera-controls
                                disable-zoom
                                disable-pan
                                disable-tap
                                interaction-prompt="none"
                                shadow-intensity="1"
                                shadow-softness="0.8"
                                exposure="1"
                                style={{
                                    width: '100%', height: '100%',
                                    '--poster-color': 'transparent',
                                }}
                            />
                        </div>

                        {/* Info mascotte */}
                        <div style={{ textAlign: 'center', minWidth: 0, width: '100%' }}>
                            <div style={{
                                fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)',
                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            }}>
                                {mascotConfig.name}
                            </div>
                            <div style={{
                                fontSize: 11, color: 'var(--text-muted)',
                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                marginTop: 2,
                                maxWidth: '100%',
                            }}>
                                {mascotConfig.description?.slice(0, 50)}...
                            </div>
                            {mascot.tags && mascot.tags.length > 0 && (
                                <div style={{ marginTop: 6, display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap', maxWidth: '100%' }}>
                                    {mascot.tags.slice(0, 3).map(tag => (
                                        <span key={tag} style={{
                                            fontSize: 9, fontWeight: 600, color: 'var(--primary)',
                                            background: 'var(--primary-soft)', padding: '2px 6px',
                                            borderRadius: 999, textTransform: 'capitalize',
                                            whiteSpace: 'nowrap',
                                        }}>
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Checkmark quand sélectionné */}
                        {isSelected && (
                            <div style={{
                                position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)',
                                width: 22, height: 22, borderRadius: '50%',
                                background: 'var(--primary)', color: '#fff',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                boxShadow: '0 2px 8px rgba(99, 102, 241, 0.4)',
                            }}>
                                <Icon name="check" size={12} />
                            </div>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

export default MascotSelector;