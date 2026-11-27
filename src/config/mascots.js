/**
 * Mascot Catalog Configuration
 *
 * Each mascot defines a 3D model with animations for the MAHOU assistant.
 * Models should be placed in public/models/ as .glb files.
 * Animation names must match the clips in the GLB file.
 */

export const MASCOTS = [
    {
        id: 'default-robot',
        name: 'Wiico',
        description: 'Le robot bienveillant original — toujours prêt à t\'aider.',
        modelPath: '/models/mascot.glb',
        previewImage: '/models/previews/wiico.png',
        animations: {
            idle: 'Idle',
            speak: 'Wave',
            happy: 'ThumbsUp',
            dance: 'Dance',
        },
        cameraOrbit: '0deg 82deg 220%',
        scale: 1.0,
        palettes: {
            dark: {
                main: [0.39, 0.4, 0.95, 1],
                grey: [0.42, 0.48, 0.62, 1],
            },
            light: {
                main: [0.31, 0.27, 0.86, 1],
                grey: [0.76, 0.82, 0.93, 1],
            },
        },
        tags: ['original', 'robot', 'gratuit'],
        featured: true,
    },
    {
        id: 'pochita',
        name: 'Pochita',
        description: 'La tronçonneuse mignonne de Chainsaw Man — petite mais puissante.',
        modelPath: '/models/pochita.glb',
        previewImage: '/models/previews/pochita.png',
        animations: {
            idle: 'Idle',
            speak: 'Speak',
            happy: 'Happy',
            dance: 'Dance',
        },
        cameraOrbit: '0deg 75deg 250%',
        scale: 1.2,
        palettes: {
            dark: {
                main: [0.95, 0.45, 0.25, 1],
                grey: [0.65, 0.35, 0.25, 1],
            },
            light: {
                main: [0.85, 0.35, 0.15, 1],
                grey: [0.75, 0.45, 0.35, 1],
            },
        },
        tags: ['anime', 'chainsaw-man', 'populaire'],
        featured: true,
    },
    {
        id: 'paimon',
        name: 'Paimon',
        description: 'La guide volante de Teyvat — toujours de bons conseils (et de la nourriture).',
        modelPath: '/models/paimon.glb',
        previewImage: '/models/previews/paimon.png',
        animations: {
            idle: 'Float',
            speak: 'Speak',
            happy: 'Clap',
            dance: 'Spin',
        },
        cameraOrbit: '0deg 70deg 280%',
        scale: 1.3,
        palettes: {
            dark: {
                main: [0.95, 0.75, 0.35, 1],
                grey: [0.85, 0.65, 0.85, 1],
            },
            light: {
                main: [0.85, 0.65, 0.25, 1],
                grey: [0.75, 0.55, 0.75, 1],
            },
        },
        tags: ['anime', 'genshin', 'volant'],
        featured: true,
    },
    {
        id: 'slime-rimuru',
        name: 'Rimuru',
        description: 'Le slime tout-puissant — s\'adapte à toutes les situations.',
        modelPath: '/models/rimuru.glb',
        previewImage: '/models/previews/slime-rimuru.png',
        animations: {
            idle: 'Idle',
            speak: 'Speak',
            happy: 'Morph',
            dance: 'Transform',
        },
        cameraOrbit: '0deg 80deg 240%',
        scale: 1.1,
        palettes: {
            dark: {
                main: [0.35, 0.65, 0.95, 1],
                grey: [0.25, 0.45, 0.65, 1],
            },
            light: {
                main: [0.25, 0.55, 0.85, 1],
                grey: [0.35, 0.55, 0.75, 1],
            },
        },
        tags: ['anime', 'slime', 'isekai'],
        featured: false,
    },
    {
        id: 'neko',
        name: 'Neko',
        description: 'Un chat kawaii qui ronronne quand tu étudies bien.',
        modelPath: '/models/neko.glb',
        previewImage: '/models/previews/neko.png',
        animations: {
            idle: 'Sleep',
            speak: 'Meow',
            happy: 'Purr',
            dance: 'Zoomies',
        },
        cameraOrbit: '0deg 85deg 220%',
        scale: 1.0,
        palettes: {
            dark: {
                main: [0.95, 0.55, 0.75, 1],
                grey: [0.75, 0.45, 0.55, 1],
            },
            light: {
                main: [0.85, 0.45, 0.65, 1],
                grey: [0.65, 0.35, 0.45, 1],
            },
        },
        tags: ['kawaii', 'chat', 'mignon'],
        featured: false,
    },
    {
        id: 'fox-spirit',
        name: 'Kitsune',
        description: 'Un esprit renard sage aux neuf queues — guide mystique.',
        modelPath: '/models/kitsune.glb',
        previewImage: '/models/previews/kitsune.png',
        animations: {
            idle: 'Idle',
            speak: 'Speak',
            happy: 'Wag',
            dance: 'Magic',
        },
        cameraOrbit: '0deg 75deg 260%',
        scale: 1.15,
        palettes: {
            dark: {
                main: [0.95, 0.65, 0.25, 1],
                grey: [0.75, 0.45, 0.25, 1],
            },
            light: {
                main: [0.85, 0.55, 0.15, 1],
                grey: [0.65, 0.35, 0.15, 1],
            },
        },
        tags: ['anime', 'kitsune', 'mystique', 'renard'],
        featured: false,
    },
];

/**
 * Get mascot by ID
 */
export function getMascotById(id) {
    return MASCOTS.find(m => m.id === id) || MASCOTS[0];
}

/**
 * Get all featured mascots
 */
export function getFeaturedMascots() {
    return MASCOTS.filter(m => m.featured);
}

/**
 * Get all mascots
 */
export function getAllMascots() {
    return MASCOTS;
}

/**
 * Default mascot ID
 */
export const DEFAULT_MASCOT_ID = 'default-robot';