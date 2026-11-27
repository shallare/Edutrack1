import axios from 'axios';
import { getSupabase, isSupabaseConfigured, SUPABASE_URL } from './supabase';

export const API_URL = isSupabaseConfigured
    ? `${SUPABASE_URL}/functions/v1/api`
    : '';

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(isSupabaseConfigured ? { apikey: process.env.REACT_APP_SUPABASE_ANON_KEY } : {}),
    },
});

function apiError(message, status = 400, extra = {}) {
    const displayMessage = message.toLowerCase().includes('invalid api key')
        ? 'La clé publique Supabase est invalide. Vérifiez la clé anon/publishable dans .env.'
        : message;
    const error = new Error(displayMessage);
    error.response = { status, data: { erreur: displayMessage, ...extra } };
    return error;
}

function requireSupabase() {
    try {
        return getSupabase();
    } catch (error) {
        throw apiError(error.message, 500);
    }
}

function response(data) {
    return { data };
}

function formatProfile(profile, email) {
    return {
        ...profile,
        email: email || profile.email,
        nom_complet: `${profile.prenom || ''} ${profile.nom || ''}`.trim(),
    };
}

function persistSession(session, profile) {
    localStorage.setItem('token', session.access_token);
    localStorage.setItem('user', JSON.stringify(formatProfile(profile, session.user.email)));
}

async function loadCurrentProfile(client, authUser) {
    const { data, error } = await client
        .from('utilisateurs')
        .select('*')
        .eq('auth_uid', authUser.id)
        .single();

    if (error) throw apiError(error.message, 401);
    return formatProfile(data, authUser.email);
}

async function signIn(email, password, acceptedRoles) {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
            sessionStorage.setItem('edutrack_pending_email', email);
            throw apiError('Vérifiez votre adresse e-mail avant de vous connecter.', 401, {
                need_verification: true,
                utilisateur_id: email,
            });
        }
        throw apiError(error.message, 401);
    }
    if (!data.session || !data.user) throw apiError('Impossible de créer une session utilisateur.', 401);

    let profile;
    try {
        profile = await loadCurrentProfile(client, data.user);
    } catch (profileError) {
        await client.auth.signOut();
        throw profileError;
    }

    if (!acceptedRoles.includes(profile.role)) {
        await client.auth.signOut();
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        throw apiError('Ce compte ne peut pas accéder à cet espace.', 403);
    }

    persistSession(data.session, profile);
    return response({ message: 'Connexion réussie', utilisateur: profile, token: data.session.access_token });
}

async function register(role, form) {
    const client = requireSupabase();
    const { data, error } = await client.auth.signUp({
        email: form.email,
        password: form.mot_de_passe,
        options: {
            data: { nom: form.nom, prenom: form.prenom, role },
        },
    });
    if (error) throw apiError(error.message, 422);
    if (!data.user) throw apiError('Impossible de créer le compte.', 500);

    sessionStorage.setItem('edutrack_pending_email', form.email);
    return response({
        message: 'Inscription réussie. Un code de vérification a été envoyé à votre adresse e-mail.',
        utilisateur_id: data.user.id,
    });
}

async function verifyEmail(code) {
    const client = requireSupabase();
    const email = sessionStorage.getItem('edutrack_pending_email');
    if (!email) throw apiError('Recommencez l’inscription pour demander un nouveau code.', 422);

    const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'signup' });
    if (error) throw apiError(error.message, 422);
    if (!data.session || !data.user) throw apiError('La vérification n’a pas créé de session.', 401);

    const profile = await loadCurrentProfile(client, data.user);
    persistSession(data.session, profile);
    sessionStorage.removeItem('edutrack_pending_email');
    return response({ message: 'E-mail vérifié avec succès.', utilisateur: profile, token: data.session.access_token });
}

async function resendVerificationCode() {
    const email = sessionStorage.getItem('edutrack_pending_email');
    if (!email) throw apiError('Recommencez l’inscription pour demander un nouveau code.', 422);

    const { error } = await requireSupabase().auth.resend({ type: 'signup', email });
    if (error) throw apiError(error.message, 422);
    return response({ message: 'Un nouveau code a été envoyé.' });
}

async function requestPasswordReset(email) {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(email);
    if (error) throw apiError(error.message, 422);
    sessionStorage.setItem('edutrack_reset_email', email);
    return response({ message: 'Si un compte existe pour cette adresse, un code de réinitialisation vient d’être envoyé.' });
}

async function resetPassword(data) {
    const client = requireSupabase();
    const email = data.email || sessionStorage.getItem('edutrack_reset_email');
    if (!email) throw apiError('Demandez un nouveau code de réinitialisation.', 422);

    const { error: verifyError } = await client.auth.verifyOtp({
        email,
        token: data.code,
        type: 'recovery',
    });
    if (verifyError) throw apiError(verifyError.message, 422);

    const { error } = await client.auth.updateUser({ password: data.nouveau_mot_de_passe });
    if (error) throw apiError(error.message, 422);

    await client.auth.signOut();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('edutrack_reset_email');
    return response({ message: 'Mot de passe réinitialisé. Vous pouvez vous connecter.' });
}

async function changePassword(data) {
    const client = requireSupabase();
    const { data: current, error: sessionError } = await client.auth.getSession();
    if (sessionError || !current.session?.user.email) throw apiError('Session expirée. Reconnectez-vous.', 401);

    const { error: verifyError } = await client.auth.signInWithPassword({
        email: current.session.user.email,
        password: data.ancien_mot_de_passe,
    });
    if (verifyError) throw apiError('L’ancien mot de passe est incorrect.', 422);

    const { error } = await client.auth.updateUser({ password: data.nouveau_mot_de_passe });
    if (error) throw apiError(error.message, 422);
    return response({ message: 'Mot de passe modifié avec succès.' });
}

const originalPost = api.post.bind(api);
const originalPut = api.put.bind(api);
const originalDelete = api.delete.bind(api);

api.interceptors.request.use(async (config) => {
    if (!isSupabaseConfigured) {
        throw apiError('Supabase n’est pas configuré. Copiez .env.example vers .env.local et renseignez les clés du projet.', 500);
    }

    const { data } = await requireSupabase().auth.getSession();
    const token = data.session?.access_token || localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

api.interceptors.response.use(
    (result) => result,
    (error) => {
        if (error.response?.status === 401) {
            const path = window.location.pathname;
            if (!path.includes('/login') && path !== '/') {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                window.location.href = '/';
            }
        }
        return Promise.reject(error);
    }
);

api.post = async (path, data, config) => {
    if (path === '/admin/login') return signIn(data.email, data.mot_de_passe, ['admin']);
    if (path === '/enseignant/login') return signIn(data.email, data.mot_de_passe, ['enseignant', 'admin']);
    if (path === '/etudiant/login') return signIn(data.email, data.mot_de_passe, ['etudiant', 'delegue']);
    if (path === '/enseignant/register') return register('enseignant', data);
    if (path === '/etudiant/register') return register('etudiant', data);
    if (path === '/verify-email') return verifyEmail(data.code);
    if (path === '/resend-code') return resendVerificationCode();
    if (path === '/mot-de-passe-oublie') return requestPasswordReset(data.email);
    if (path === '/mot-de-passe-reinitialiser') return resetPassword(data);
    if (path === '/logout') {
        const { error } = await requireSupabase().auth.signOut();
        if (error) throw apiError(error.message, 500);
        return response({ message: 'Déconnexion réussie' });
    }
    return originalPost(path, data, config);
};

api.put = async (path, data, config) => {
    if (path === '/mot-de-passe') return changePassword(data);
    if (path === '/etudiant/profil') {
        const res = await originalPut(path, data, config);
        // Update localStorage with fresh profile including mascotte_id
        if (res.data?.utilisateur) {
            localStorage.setItem('user', JSON.stringify(res.data.utilisateur));
        }
        return res;
    }
    return originalPut(path, data, config);
};

api.delete = (path, config) => originalDelete(path, config);

// ─── Mes Cours Personnels ─────────────────────────────────────────────────────
export const mesCours = {
    lister: () => api.get('/etudiant/mes-cours'),
    creer: (data) => api.post('/etudiant/mes-cours', data),
    modifier: (id, data) => api.put(`/etudiant/mes-cours/${id}`, data),
    supprimer: (id) => api.delete(`/etudiant/mes-cours/${id}`),
    lienPartage: (id) => api.get(`/etudiant/mes-cours/${id}/partage`),
};

export const courseDocuments = {
    lister: (courseId) => api.get(`/etudiant/mes-cours/${courseId}/documents`),
    enregistrer: (courseId, data) => api.post(`/etudiant/mes-cours/${courseId}/documents`, data),
    url: (courseId, documentId) => api.get(`/etudiant/mes-cours/${courseId}/documents/${documentId}/url`),
    supprimer: (courseId, documentId) => api.delete(`/etudiant/mes-cours/${courseId}/documents/${documentId}`),
};

export async function uploadCourseDocument(courseId, file) {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const mimeType = extension === 'pdf'
        ? 'application/pdf'
        : extension === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : '';
    if (!mimeType) throw apiError('Seuls les fichiers PDF et DOCX sont acceptés.', 400);
    if (file.size < 1 || file.size > 15 * 1024 * 1024) {
        throw apiError('Le fichier doit faire moins de 15 Mo.', 400);
    }

    const client = requireSupabase();
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) throw apiError('Session expirée. Reconnectez-vous.', 401);

    const storagePath = `${user.id}/${courseId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await client.storage.from('course-documents').upload(storagePath, file, {
        contentType: mimeType,
        upsert: false,
    });
    if (uploadError) throw apiError(uploadError.message, 400);

    try {
        const { data } = await courseDocuments.enregistrer(courseId, {
            storage_path: storagePath,
            file_name: file.name,
            mime_type: mimeType,
            file_size: file.size,
        });
        return data;
    } catch (error) {
        const { error: cleanupError } = await client.storage.from('course-documents').remove([storagePath]);
        if (cleanupError) {
            throw apiError(`${error.message} Le fichier temporaire n’a pas pu être supprimé : ${cleanupError.message}`, 500);
        }
        throw error;
    }
}

export const mahou = {
    chat: async (data) => {
        try {
            return await api.post('/etudiant/mahou', data);
        } catch (error) {
            if (error.response?.status === 404
                && error.response?.data?.erreur === 'Route Supabase inconnue.') {
                throw apiError(
                    'La fonction Supabase « api » déployée ne connaît pas encore la route MAHOU. Redéployez-la avec « supabase functions deploy api ».',
                    404,
                );
            }
            throw error;
        }
    },
    executeAction: (data) => api.post('/etudiant/mahou/action', data),
};

// ─── Mascottes ────────────────────────────────────────────────────────────────
export const mascotte = {
    lister: () => api.get('/etudiant/mascottes'),
};

// ─── Messagerie entre camarades ───────────────────────────────────────────────
export const messagerie = {
    conversation: (camaradeId) => api.get(`/etudiant/messages/${camaradeId}`),
    envoyer: (camaradeId, contenu) => api.post(`/etudiant/messages/${camaradeId}`, { contenu }),
    nonLus: () => api.get('/etudiant/messages-non-lus'),
};

// ─── Upload d'illustrations ───────────────────────────────────────────────────
export async function uploadImage(blob) {
    const client = requireSupabase();
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) throw apiError('Session expirée. Reconnectez-vous.', 401);

    const path = `${user.id}/${crypto.randomUUID()}.png`;
    const { error } = await client.storage.from('illustrations').upload(path, blob, {
        contentType: blob.type || 'image/png',
        upsert: false,
    });
    if (error) throw apiError(error.message, 400);
    return client.storage.from('illustrations').getPublicUrl(path).data.publicUrl;
}

export default api;
