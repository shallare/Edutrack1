import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

const fail = (message: string, status = 400) => json({ erreur: message, message, errors: {} }, status);

Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !anonKey || !serviceKey) return fail('Configuration Supabase incomplète.', 500);

    const authorization = request.headers.get('Authorization') ?? '';
    const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const admin = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });

    const pathname = new URL(request.url).pathname;
    const apiRouteIndex = pathname.indexOf('/api/');
    const path = apiRouteIndex >= 0
        ? pathname.slice(apiRouteIndex + '/api'.length)
        : pathname.endsWith('/api')
            ? '/'
            : pathname.replace(/^\/functions\/v1\/[^/]+/, '') || '/';
    const parts = path.split('/').filter(Boolean);
    const method = request.method;
    let body: Record<string, any> = {};
    if (method !== 'GET' && method !== 'DELETE') {
        try {
            body = await request.json();
        } catch {
            return fail('Le corps de la requête doit être un JSON valide.', 400);
        }
    }

    try {
        if (method === 'GET' && parts[0] === 'partage' && parts[1]) {
            const { data, error } = await admin.rpc('get_cours_partage', { p_token: parts[1] });
            if (error) throw error;
            return data ? json(data) : fail('Ce lien de partage est invalide ou a été révoqué.', 404);
        }

        const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
        if (!accessToken) return fail('Session expirée. Reconnectez-vous.', 401);

        const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
        if (authError || !authData.user) return fail('Session expirée. Reconnectez-vous.', 401);

        const { data: profile, error: profileError } = await admin
            .from('utilisateurs')
            .select('*')
            .eq('auth_uid', authData.user.id)
            .single();
        if (profileError || !profile) return fail('Profil utilisateur introuvable.', 401);

        const requireRole = (...roles: string[]) => {
            if (!roles.includes(profile.role)) throw Object.assign(new Error('Accès interdit.'), { status: 403 });
        };
        const getData = async (query: PromiseLike<{ data: any; error: any }>) => {
            const { data, error } = await query;
            if (error) throw error;
            return data;
        };
        const getCount = async (query: PromiseLike<{ count: number | null; error: any }>) => {
            const { count, error } = await query;
            if (error) throw error;
            return count ?? 0;
        };
        const userId = profile.id;

        if (method === 'POST' && path === '/logout') return json({ message: 'Déconnexion réussie' });
        if (method === 'GET' && path === '/profil') return json(formatProfile(profile, authData.user.email));

        if (method === 'PUT' && path === '/mot-de-passe') {
            const { error } = await userClient.auth.updateUser({ password: body.nouveau_mot_de_passe });
            if (error) throw error;
            return json({ message: 'Mot de passe modifié avec succès.' });
        }

        if (method === 'GET' && path === '/admin/dashboard') {
            requireRole('admin');
            const [students, teachers, classes, subjects, pending, latest] = await Promise.all([
                getCount(admin.from('utilisateurs').select('id', { count: 'exact', head: true }).in('role', ['etudiant', 'delegue'])),
                getCount(admin.from('utilisateurs').select('id', { count: 'exact', head: true }).eq('role', 'enseignant')),
                getCount(admin.from('classes').select('id', { count: 'exact', head: true })),
                getCount(admin.from('matieres').select('id', { count: 'exact', head: true })),
                getCount(admin.from('utilisateurs').select('id', { count: 'exact', head: true }).in('role', ['etudiant', 'delegue']).eq('est_valide', false)),
                getData(admin.from('utilisateurs').select('*').in('role', ['etudiant', 'delegue']).order('created_at', { ascending: false }).limit(6)),
            ]);
            return json({
                stats: { etudiants: students, enseignants: teachers, classes, matieres: subjects },
                etudiants_en_attente: pending,
                derniers_inscrits: latest.map(formatProfile),
            });
        }

        if (method === 'GET' && path === '/admin/etudiants') {
            requireRole('admin');
            const data = await getData(admin.from('utilisateurs').select('*').in('role', ['etudiant', 'delegue']).order('created_at', { ascending: false }));
            return json(data.map(formatProfile));
        }
        if (method === 'PUT' && /^\/admin\/etudiant\/\d+\/(valider|bloquer)$/.test(path)) {
            requireRole('admin');
            const [, , id, action] = path.split('/');
            const { data, error } = await admin.from('utilisateurs')
                .update({ est_valide: action === 'valider', updated_at: new Date().toISOString() })
                .eq('id', id).in('role', ['etudiant', 'delegue']).select('*').single();
            if (error) throw error;
            return json({ message: action === 'valider' ? 'Étudiant validé' : 'Étudiant bloqué', etudiant: formatProfile(data) });
        }

        if (method === 'GET' && path === '/admin/enseignants') {
            requireRole('admin');
            const data = await getData(admin.from('utilisateurs').select('*').eq('role', 'enseignant').order('nom'));
            return json(data.map(formatProfile));
        }
        if (method === 'POST' && path === '/admin/enseignant/creer') {
            requireRole('admin');
            const partsNom = String(body.nom_complet ?? '').trim().split(/\s+/, 2);
            const { data, error } = await admin.auth.admin.createUser({
                email: body.email,
                password: body.mot_de_passe,
                email_confirm: true,
                user_metadata: { prenom: partsNom[0] ?? '', nom: partsNom[1] ?? partsNom[0] ?? '', role: 'enseignant' },
            });
            if (error) throw error;
            const { data: teacher, error: teacherError } = await admin.from('utilisateurs')
                .update({ telephone: body.telephone ?? null, est_valide: true, email_verified_at: new Date().toISOString() })
                .eq('auth_uid', data.user.id).select('*').single();
            if (teacherError) throw teacherError;
            return json({ message: 'Enseignant créé avec succès', enseignant: formatProfile(teacher) }, 201);
        }

        if (method === 'GET' && path === '/admin/classes') {
            requireRole('admin', 'enseignant', 'delegue');
            return json(await getData(admin.from('classes').select('*').order('nom')));
        }
        if (method === 'POST' && path === '/admin/classe/creer') {
            requireRole('admin');
            const data = await getData(admin.from('classes').insert(body).select('*').single());
            return json({ message: 'Classe créée avec succès', classe: data }, 201);
        }
        if (method === 'POST' && path === '/admin/etudiant/ajouter-classe') {
            requireRole('admin');
            const { data: student, error: studentError } = await admin.from('utilisateurs')
                .select('id').eq('id', body.etudiant_id).in('role', ['etudiant', 'delegue']).maybeSingle();
            if (studentError) throw studentError;
            if (!student) return fail('Étudiant introuvable.', 404);
            const data = await getData(admin.from('etudiant_classe')
                .insert({ etudiant_id: body.etudiant_id, classe_id: body.classe_id, est_delegue: false })
                .select('*').single());
            return json({ message: 'Étudiant ajouté à la classe', membership: data }, 201);
        }
        if (method === 'POST' && path === '/admin/etudiant/nommer-delegue') {
            requireRole('admin');
            const { error } = await userClient.rpc('nommer_delegue', {
                p_etudiant_id: body.etudiant_id,
                p_classe_id: body.classe_id,
            });
            if (error) throw error;
            return json({ message: 'Délégué nommé avec succès' });
        }
        if (method === 'GET' && /^\/admin\/classe\/\d+\/etudiants$/.test(path)) {
            requireRole('admin');
            const id = parts[2];
            const memberships = await getData(admin.from('etudiant_classe').select('etudiant_id, est_delegue').eq('classe_id', id));
            if (!memberships.length) return json([]);
            const ids = memberships.map((row: any) => row.etudiant_id);
            const profiles = await getData(admin.from('utilisateurs').select('*').in('id', ids));
            const delegateIds = new Set(memberships.filter((row: any) => row.est_delegue).map((row: any) => row.etudiant_id));
            return json(profiles.map((row: any) => ({ ...formatProfile(row), est_delegue: delegateIds.has(row.id) })));
        }

        if (method === 'GET' && path === '/admin/matieres') {
            requireRole('admin', 'enseignant', 'delegue');
            return json(await getData(admin.from('matieres').select('*').order('nom')));
        }
        if (method === 'POST' && path === '/admin/matiere/creer') {
            requireRole('admin');
            const data = await getData(admin.from('matieres').insert(body).select('*').single());
            return json({ message: 'Matière créée avec succès', matiere: data }, 201);
        }
        if (method === 'POST' && path === '/admin/enseignant/assigner') {
            requireRole('admin');
            const data = await getData(admin.from('assignations').insert(body).select('*').single());
            return json({ message: 'Enseignant assigné avec succès', assignation: data }, 201);
        }
        if (method === 'GET' && path === '/admin/assignations') {
            requireRole('admin');
            const data = await getData(admin.from('assignations').select(`
                *,
                enseignant:utilisateurs!assignations_enseignant_id_fkey(id, nom, prenom, email),
                matiere:matieres(*),
                classe:classes(*)
            `).order('created_at', { ascending: false }));
            return json(data);
        }

        if (method === 'GET' && path === '/enseignant/cours') {
            requireRole('enseignant', 'admin');
            const query = admin.from('cours').select(`
                *,
                matiere:matieres(*),
                classe:classes(*),
                createur:utilisateurs!cours_cree_par_fkey(id, nom, prenom)
            `).order('date', { ascending: false });
            let teacherQuery = query;
            if (profile.role === 'enseignant') {
                const assignments = await getData(admin.from('assignations')
                    .select('matiere_id, classe_id').eq('enseignant_id', userId));
                const filters = [`cree_par.eq.${userId}`, `valide_par.eq.${userId}`];
                for (const assignment of assignments) {
                    filters.push(`and(matiere_id.eq.${assignment.matiere_id},classe_id.eq.${assignment.classe_id})`);
                }
                teacherQuery = query.or(filters.join(','));
            }
            const data = await getData(teacherQuery);
            return json(data.map((item: any) => ({
                ...item,
                createur: formatProfile(item.createur),
            })));
        }
        if (method === 'GET' && path === '/etudiant/cours') {
            requireRole('etudiant', 'delegue');
            const classIds = await getData(admin.from('etudiant_classe').select('classe_id').eq('etudiant_id', userId));
            if (!classIds.length) return json([]);
            const data = await getData(admin.from('cours').select('*, matiere:matieres(*), classe:classes(*)')
                .in('classe_id', classIds.map((row: any) => row.classe_id))
                .order('date', { ascending: false }));
            return json(data);
        }
        if (method === 'POST' && path === '/cours/creer') {
            requireRole('delegue', 'enseignant', 'admin');
            if (profile.role === 'enseignant') {
                const { data: assignment, error: assignmentError } = await admin.from('assignations')
                    .select('id').eq('enseignant_id', userId)
                    .eq('matiere_id', body.matiere_id).eq('classe_id', body.classe_id).maybeSingle();
                if (assignmentError) throw assignmentError;
                if (!assignment) return fail('Cette matière n’est pas assignée à cet enseignant pour cette classe.', 403);
            }
            if (profile.role === 'delegue') {
                const { data: membership, error: membershipError } = await admin.from('etudiant_classe')
                    .select('id').eq('etudiant_id', userId).eq('classe_id', body.classe_id).maybeSingle();
                if (membershipError) throw membershipError;
                if (!membership) return fail('Vous ne pouvez créer un cours que pour votre classe.', 403);
            }
            const data = await getData(admin.from('cours').insert({
                ...body,
                cree_par: userId,
                statut: 'en_attente',
            }).select('*').single());
            return json({ message: 'Cours créé avec succès', cours: data }, 201);
        }
        if (method === 'PUT' && /^\/cours\/\d+\/valider$/.test(path)) {
            requireRole('enseignant', 'admin');
            const id = parts[1];
            if (profile.role === 'enseignant') await requireCourseAssignment(admin, id, userId);
            const { data, error } = await admin.from('cours').update({
                statut: 'valide',
                valide_par: userId,
                date_validation: new Date().toISOString(),
                signature_prof: `${profile.prenom} ${profile.nom}`.trim(),
            }).eq('id', id).select('*, matiere:matieres(*), classe:classes(*)').single();
            if (error) throw error;
            return json({ message: 'Cours validé', cours: data });
        }
        if (method === 'PUT' && /^\/cours\/\d+\/corriger$/.test(path)) {
            requireRole('enseignant', 'admin');
            if (profile.role === 'enseignant') await requireCourseAssignment(admin, parts[1], userId);
            const { data, error } = await admin.from('cours').update({
                titre_chapitre: body.titre_chapitre,
                numero_chapitre: body.numero_chapitre,
                resume: body.resume,
                statut: 'corrige',
                valide_par: userId,
            }).eq('id', parts[1]).select('*, matiere:matieres(*), classe:classes(*)').single();
            if (error) throw error;
            return json({ message: 'Cours corrigé', cours: data });
        }
        if (method === 'GET' && /^\/cours\/\d+\/evaluations$/.test(path)) {
            requireRole('enseignant', 'admin');
            const data = await getData(userClient.rpc('get_evaluations_anonymes', { p_cours_id: Number(parts[1]) }));
            return json(data);
        }
        if (method === 'POST' && path === '/cours/noter') {
            requireRole('etudiant', 'delegue');
            await requireCourseMembership(admin, body.cours_id, userId);
            const { data, error } = await admin.from('evaluations').upsert({
                ...body,
                etudiant_id: userId,
                est_anonyme: true,
            }, { onConflict: 'cours_id,etudiant_id' }).select('*').single();
            if (error) throw error;
            return json({ message: 'Évaluation enregistrée', evaluation: data }, 201);
        }

        if (method === 'GET' && path === '/etudiant/mes-cours') {
            requireRole('etudiant', 'delegue');
            return json(await getData(admin.from('mes_cours_personnels').select('*').eq('etudiant_id', userId).order('updated_at', { ascending: false })));
        }
        if (method === 'POST' && path === '/etudiant/mahou') {
            requireRole('etudiant', 'delegue');
            const apiKey = Deno.env.get('GROQ_API_KEY');
            if (!apiKey) return fail('MAHOU n’est pas encore configuré. Ajoutez le secret GROQ_API_KEY aux fonctions Supabase.', 503);

            const availableCourses = await getData(admin.from('mes_cours_personnels')
                .select('id, titre').eq('etudiant_id', userId).order('titre'));
            const messages = Array.isArray(body.messages) ? body.messages : [];
            const courseContext = typeof body.courseContext === 'string' ? body.courseContext : '';
            const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.slice(0, 200) : '';
            if (messages.length < 1 || messages.length > 12 || courseContext.length > 12000) {
                return fail('La conversation ou le contenu du cours dépasse la limite autorisée.', 413);
            }
            const normalizedMessages = messages.map((message: any) => ({
                role: message?.role,
                content: typeof message?.content === 'string' ? message.content.trim() : '',
            }));
            if (normalizedMessages.some((message: any) =>
                !['user', 'assistant'].includes(message.role) || !message.content || message.content.length > 4000
            )) {
                return fail('La conversation contient un message invalide ou trop long.', 400);
            }
            if (normalizedMessages.reduce((total: number, message: any) => total + message.content.length, 0) > 12000) {
                return fail('La conversation dépasse la limite de contenu autorisée.', 413);
            }

            const systemPrompt = [
                'Tu es MAHOU, un assistant pédagogique bienveillant qui répond en français.',
                'Aide à comprendre les cours, créer des résumés structurés, des fiches de révision et des quiz avec corrigés.',
                'Appuie-toi d’abord sur le contenu fourni, signale clairement toute information manquante et ne prétends pas connaître le cours si le contexte est vide.',
                'Encourage l’apprentissage et explique les réponses plutôt que de simplement donner des solutions.',
                'Tu peux proposer de créer une fiche de cours ou d’enregistrer des notes uniquement avec les outils fournis. Une proposition sera soumise à confirmation explicite avant toute modification.',
                'Ne propose aucun outil si la demande ne l’exige pas clairement. Pour une note, ne devine jamais sa valeur ni son type ; demande les informations manquantes.',
                `Cours personnels existants : ${availableCourses.map((course: any) => course.titre).join(', ') || 'aucun'}.`,
                courseTitle ? `Cours sélectionné : ${courseTitle}.` : '',
                courseContext ? `CONTENU DU COURS :\n${courseContext}` : '',
            ].filter(Boolean).join('\n\n');

            const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: 'openai/gpt-oss-120b',
                    messages: [{ role: 'system', content: systemPrompt }, ...normalizedMessages],
                    tools: [
                        {
                            type: 'function',
                            function: {
                                name: 'propose_create_course',
                                description: 'Propose la création d’une fiche de cours personnel. Ne l’utilise que si l’étudiant demande clairement de créer/ajouter un cours.',
                                parameters: {
                                    type: 'object',
                                    properties: {
                                        title: { type: 'string', minLength: 1, maxLength: 120 },
                                        description: { type: 'string', maxLength: 500 },
                                    },
                                    required: ['title', 'description'],
                                    additionalProperties: false,
                                },
                            },
                        },
                        {
                            type: 'function',
                            function: {
                                name: 'propose_record_grades',
                                description: 'Propose d’ajouter des notes données explicitement par l’étudiant à un cours existant. Les notes sont sur 20.',
                                parameters: {
                                    type: 'object',
                                    properties: {
                                        course_title: { type: 'string', minLength: 1, maxLength: 120 },
                                        grades: {
                                            type: 'array',
                                            minItems: 1,
                                            maxItems: 5,
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    type: { type: 'string', enum: ['interrogation', 'devoir'] },
                                                    score: { type: 'number', minimum: 0, maximum: 20 },
                                                },
                                                required: ['type', 'score'],
                                                additionalProperties: false,
                                            },
                                        },
                                    },
                                    required: ['course_title', 'grades'],
                                    additionalProperties: false,
                                },
                            },
                        },
                    ],
                    tool_choice: 'auto',
                    max_tokens: 1200,
                    temperature: 0.4,
                }),
            });
            if (!groqResponse.ok) {
                const providerError = await groqResponse.json().catch(() => null);
                console.error('Groq request failed:', groqResponse.status, providerError?.error?.message ?? 'Unknown provider error');
                const providerStatus = groqResponse.status;
                return fail(
                    providerStatus === 401 || providerStatus === 403
                        ? 'Groq refuse la clé configurée. Vérifiez que GROQ_API_KEY est une clé Groq active, puis redéployez la fonction api.'
                        : providerStatus === 404
                            ? 'Le modèle Groq demandé est introuvable ou inaccessible. Vérifiez le modèle configuré dans la fonction api.'
                            : providerStatus === 429
                                ? 'La limite de requêtes ou de quota Groq est atteinte. Réessayez plus tard ou vérifiez votre compte Groq.'
                                : providerStatus >= 500
                                    ? 'Groq rencontre un incident temporaire. Réessayez dans quelques instants.'
                                    : `Groq a refusé la requête (HTTP ${providerStatus}). Vérifiez les logs de la fonction api dans Supabase.`,
                    providerStatus === 429 ? 429 : 502,
                );
            }
            const completion = await groqResponse.json();
            const assistantMessage = completion.choices?.[0]?.message;
            const toolCall = assistantMessage?.tool_calls?.[0];
            if (toolCall && assistantMessage.tool_calls.length === 1) {
                let proposal: Record<string, any> | null = null;
                try {
                    const argumentsValue = JSON.parse(toolCall.function.arguments);
                    if (toolCall.function.name === 'propose_create_course') {
                        const title = String(argumentsValue.title ?? '').trim();
                        const description = String(argumentsValue.description ?? '').trim();
                        if (title && title.length <= 120 && description.length <= 500) {
                            proposal = { type: 'create_course', title, description };
                        }
                    } else if (toolCall.function.name === 'propose_record_grades') {
                        const courseName = String(argumentsValue.course_title ?? '').trim();
                        const grades = Array.isArray(argumentsValue.grades) ? argumentsValue.grades : [];
                        const matchedCourses = availableCourses.filter((course: any) =>
                            course.titre.trim().toLocaleLowerCase() === courseName.toLocaleLowerCase()
                        );
                        const validGrades = grades.length > 0 && grades.length <= 5 && grades.every((grade: any) =>
                            ['interrogation', 'devoir'].includes(grade.type)
                            && typeof grade.score === 'number'
                            && Number.isFinite(grade.score)
                            && grade.score >= 0
                            && grade.score <= 20
                        );
                        if (courseName && validGrades) {
                            proposal = {
                                type: 'record_grades',
                                course_title: courseName,
                                grades,
                                course_id: matchedCourses.length === 1 ? matchedCourses[0].id : null,
                                matching_course_ids: matchedCourses.map((course: any) => course.id),
                            };
                        }
                    }
                } catch (toolError) {
                    console.error('Invalid MAHOU action proposal:', (toolError as Error)?.message ?? 'Invalid tool arguments');
                }
                if (proposal) {
                    return json({
                        answer: typeof assistantMessage.content === 'string' && assistantMessage.content.trim()
                            ? assistantMessage.content.trim()
                            : proposal.type === 'create_course'
                                ? `Je peux créer le cours « ${proposal.title} ». Confirme pour l’ajouter.`
                                : `Je peux enregistrer ces notes pour « ${proposal.course_title} ». Vérifie-les avant de confirmer.`,
                        actionProposal: proposal,
                    });
                }
            }
            const answer = assistantMessage?.content;
            if (typeof answer !== 'string' || !answer.trim()) {
                return fail('MAHOU n’a pas pu générer de réponse. Réessayez.', 502);
            }
            return json({ answer: answer.trim() });
        }
        if (method === 'POST' && path === '/etudiant/mahou/action') {
            requireRole('etudiant', 'delegue');
            if (body.type === 'create_course') {
                const title = typeof body.title === 'string' ? body.title.trim() : '';
                const description = typeof body.description === 'string' ? body.description.trim() : '';
                if (!title || title.length > 120 || description.length > 500) {
                    return fail('Le titre ou la description du cours est invalide.', 400);
                }
                const { data: last } = await admin.from('mes_cours_personnels').select('ordre')
                    .eq('etudiant_id', userId).order('ordre', { ascending: false }).limit(1).maybeSingle();
                const course = await getData(admin.from('mes_cours_personnels').insert({
                    titre: title,
                    description,
                    contenu: '',
                    etudiant_id: userId,
                    ordre: (last?.ordre ?? 0) + 1,
                    share_token: crypto.randomUUID().replaceAll('-', ''),
                }).select('*').single());
                return json({ message: 'Cours créé.', cours: course }, 201);
            }
            if (body.type === 'record_grades') {
                const courseId = Number(body.course_id);
                const grades = Array.isArray(body.grades) ? body.grades : [];
                if (!Number.isInteger(courseId) || courseId < 1 || grades.length < 1 || grades.length > 5
                    || !grades.every((grade: any) =>
                        ['interrogation', 'devoir'].includes(grade.type)
                        && typeof grade.score === 'number'
                        && Number.isFinite(grade.score)
                        && grade.score >= 0
                        && grade.score <= 20
                    )) {
                    return fail('Le cours ou les notes à enregistrer sont invalides.', 400);
                }
                const oldCourse = await getData(admin.from('mes_cours_personnels')
                    .select('id, titre, notes_interrogation, notes_devoir')
                    .eq('id', courseId).eq('etudiant_id', userId).maybeSingle());
                if (!oldCourse) return fail('Cours introuvable.', 404);
                const interros = [...(oldCourse.notes_interrogation || [])];
                const devoirs = [...(oldCourse.notes_devoir || [])];
                for (const grade of grades) {
                    (grade.type === 'interrogation' ? interros : devoirs).push(grade.score);
                }
                const interroMean = interros.length
                    ? Math.round((interros.reduce((sum: number, score: number) => sum + score, 0) / interros.length) * 100) / 100
                    : null;
                const devoirMean = devoirs.length
                    ? devoirs.reduce((sum: number, score: number) => sum + score, 0) / devoirs.length
                    : null;
                const course = await getData(admin.from('mes_cours_personnels').update({
                    notes_interrogation: interros,
                    notes_devoir: devoirs,
                    moyenne_interro: interroMean,
                    moyenne_matiere: interroMean !== null && devoirMean !== null
                        ? Math.round(((interroMean + devoirMean) / 2) * 100) / 100
                        : null,
                    updated_at: new Date().toISOString(),
                }).eq('id', courseId).eq('etudiant_id', userId).select('*').single());
                return json({ message: 'Notes enregistrées.', cours: course });
            }
            return fail('Action MAHOU non autorisée.', 400);
        }
        if (method === 'GET' && /^\/etudiant\/mes-cours\/\d+\/documents$/.test(path)) {
            requireRole('etudiant', 'delegue');
            const courseId = parts[2];
            const { data: course, error: courseError } = await admin.from('mes_cours_personnels')
                .select('id').eq('id', courseId).eq('etudiant_id', userId).maybeSingle();
            if (courseError) throw courseError;
            if (!course) return fail('Cours introuvable.', 404);
            return json(await getData(admin.from('course_documents').select('*')
                .eq('course_id', courseId).eq('student_id', userId).order('created_at', { ascending: false })));
        }
        if (method === 'POST' && /^\/etudiant\/mes-cours\/\d+\/documents$/.test(path)) {
            requireRole('etudiant', 'delegue');
            const courseId = parts[2];
            const { data: course, error: courseError } = await admin.from('mes_cours_personnels')
                .select('id').eq('id', courseId).eq('etudiant_id', userId).maybeSingle();
            if (courseError) throw courseError;
            if (!course) return fail('Cours introuvable.', 404);

            const mimeTypes = [
                'application/pdf',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            ];
            const storagePath = typeof body.storage_path === 'string' ? body.storage_path : '';
            const fileName = typeof body.file_name === 'string' ? body.file_name.trim() : '';
            const mimeType = typeof body.mime_type === 'string' ? body.mime_type : '';
            const fileSize = Number(body.file_size);
            const expectedPrefix = `${authData.user.id}/${courseId}/`;
            if (!storagePath.startsWith(expectedPrefix)
                || !/^[0-9a-f-]{36}\.(pdf|docx)$/i.test(storagePath.slice(expectedPrefix.length))
                || !fileName || fileName.length > 255 || !mimeTypes.includes(mimeType)
                || !Number.isInteger(fileSize) || fileSize < 1 || fileSize > 15728640) {
                return fail('Les informations du document sont invalides ou dépassent les limites autorisées.', 400);
            }
            const extension = storagePath.split('.').pop()?.toLowerCase();
            if ((extension === 'pdf' && mimeType !== 'application/pdf')
                || (extension === 'docx' && mimeType !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')) {
                return fail('Le type du fichier ne correspond pas à son extension.', 400);
            }
            const data = await getData(admin.from('course_documents').insert({
                course_id: courseId,
                student_id: userId,
                storage_path: storagePath,
                file_name: fileName,
                mime_type: mimeType,
                file_size: fileSize,
            }).select('*').single());
            return json(data, 201);
        }
        if (method === 'GET' && /^\/etudiant\/mes-cours\/\d+\/documents\/[0-9a-f-]{36}\/url$/i.test(path)) {
            requireRole('etudiant', 'delegue');
            const { data: document, error: documentError } = await admin.from('course_documents')
                .select('storage_path').eq('id', parts[4]).eq('course_id', parts[2]).eq('student_id', userId).maybeSingle();
            if (documentError) throw documentError;
            if (!document) return fail('Document introuvable.', 404);
            const { data, error } = await admin.storage.from('course-documents')
                .createSignedUrl(document.storage_path, 300);
            if (error) throw error;
            return json({ signed_url: data.signedUrl });
        }
        if (method === 'DELETE' && /^\/etudiant\/mes-cours\/\d+\/documents\/[0-9a-f-]{36}$/i.test(path)) {
            requireRole('etudiant', 'delegue');
            const { data: document, error: documentError } = await admin.from('course_documents')
                .select('id, storage_path').eq('id', parts[4]).eq('course_id', parts[2]).eq('student_id', userId).maybeSingle();
            if (documentError) throw documentError;
            if (!document) return fail('Document introuvable.', 404);
            const { error: storageError } = await admin.storage.from('course-documents').remove([document.storage_path]);
            if (storageError) throw storageError;
            const { error } = await admin.from('course_documents').delete().eq('id', document.id).eq('student_id', userId);
            if (error) throw error;
            return json({ message: 'Document supprimé.' });
        }
        if (method === 'POST' && path === '/etudiant/mes-cours') {
            requireRole('etudiant', 'delegue');
            const { data: last } = await admin.from('mes_cours_personnels').select('ordre')
                .eq('etudiant_id', userId).order('ordre', { ascending: false }).limit(1).maybeSingle();
            const data = await getData(admin.from('mes_cours_personnels').insert({
                ...body,
                etudiant_id: userId,
                ordre: (last?.ordre ?? 0) + 1,
                share_token: crypto.randomUUID().replaceAll('-', ''),
            }).select('*').single());
            return json({ message: 'Cours créé', cours: data }, 201);
        }
        if (method === 'PUT' && /^\/etudiant\/mes-cours\/\d+$/.test(path)) {
            requireRole('etudiant', 'delegue');
            const changes = { ...body, updated_at: new Date().toISOString() };
            const { data: oldCourse } = await admin.from('mes_cours_personnels').select('*')
                .eq('id', parts[2]).eq('etudiant_id', userId).maybeSingle();
            if (!oldCourse) return fail('Cours introuvable.', 404);
            if ('notes_interrogation' in changes || 'notes_devoir' in changes) {
                const interros = changes.notes_interrogation ?? oldCourse.notes_interrogation ?? [];
                const devoirs = changes.notes_devoir ?? oldCourse.notes_devoir ?? [];
                changes.moyenne_interro = interros.length
                    ? Math.round((interros.reduce((sum: number, value: number) => sum + Number(value), 0) / interros.length) * 100) / 100
                    : null;
                const moyenneDevoir = devoirs.length
                    ? devoirs.reduce((sum: number, value: number) => sum + Number(value), 0) / devoirs.length
                    : null;
                changes.moyenne_matiere = changes.moyenne_interro !== null && moyenneDevoir !== null
                    ? Math.round(((changes.moyenne_interro + moyenneDevoir) / 2) * 100) / 100
                    : null;
            }
            const data = await getData(admin.from('mes_cours_personnels').update(changes)
                .eq('id', parts[2]).eq('etudiant_id', userId).select('*').single());
            return json({ message: 'Cours mis à jour', cours: data });
        }
        if (method === 'DELETE' && /^\/etudiant\/mes-cours\/\d+$/.test(path)) {
            requireRole('etudiant', 'delegue');
            const { data: documents, error: documentsError } = await admin.from('course_documents')
                .select('storage_path').eq('course_id', parts[2]).eq('student_id', userId);
            if (documentsError) throw documentsError;
            if (documents.length) {
                const { error: storageError } = await admin.storage.from('course-documents')
                    .remove(documents.map((document: any) => document.storage_path));
                if (storageError) throw storageError;
            }
            const { error } = await admin.from('mes_cours_personnels').delete().eq('id', parts[2]).eq('etudiant_id', userId);
            if (error) throw error;
            return json({ message: 'Cours supprimé' });
        }
        if (method === 'GET' && /^\/etudiant\/mes-cours\/\d+\/partage$/.test(path)) {
            requireRole('etudiant', 'delegue');
            const { data: course, error } = await admin.from('mes_cours_personnels').select('share_token')
                .eq('id', parts[2]).eq('etudiant_id', userId).single();
            if (error) throw error;
            const token = course.share_token || crypto.randomUUID().replaceAll('-', '');
            if (!course.share_token) {
                const { error: updateError } = await admin.from('mes_cours_personnels').update({ share_token: token })
                    .eq('id', parts[2]).eq('etudiant_id', userId);
                if (updateError) throw updateError;
            }
            return json({ share_token: token });
        }

        if (method === 'GET' && path === '/etudiant/camarades') {
            requireRole('etudiant', 'delegue');
            const memberships = await getData(admin.from('etudiant_classe').select('classe_id').eq('etudiant_id', userId));
            let query = admin.from('utilisateurs').select('id, nom, prenom, role').in('role', ['etudiant', 'delegue']).neq('id', userId);
            if (memberships.length) {
                const ids = await getStudentIdsForClasses(admin, memberships.map((item: any) => item.classe_id));
                if (!ids.length) return json([]);
                query = query.in('id', ids);
            } else {
                query = query.eq('est_valide', true);
            }
            const classmates = await getData(query.order('prenom'));
            return json(classmates.map((item: any) => ({
                id: item.id,
                nom: `${item.prenom} ${item.nom}`.trim(),
                role: item.role,
                est_delegue: item.role === 'delegue',
                enLigne: false,
            })));
        }

        if (method === 'GET' && path === '/etudiant/messages-non-lus') {
            requireRole('etudiant', 'delegue');
            const messages = await getData(admin.from('messages').select('expediteur_id').eq('destinataire_id', userId).is('lu_le', null));
            const counts: Record<string, number> = {};
            for (const item of messages) counts[item.expediteur_id] = (counts[item.expediteur_id] ?? 0) + 1;
            return json(counts);
        }
        if (parts[0] === 'etudiant' && parts[1] === 'messages' && parts[2] && /^\d+$/.test(parts[2])) {
            requireRole('etudiant', 'delegue');
            const otherId = Number(parts[2]);
            if (otherId === userId) return fail('Interlocuteur introuvable.', 404);
            const { data: other, error: otherError } = await admin.from('utilisateurs').select('id, role')
                .eq('id', otherId).in('role', ['etudiant', 'delegue']).maybeSingle();
            if (otherError) throw otherError;
            if (!other) return fail('Interlocuteur introuvable.', 404);

            if (method === 'GET') {
                const { error: markError } = await admin.from('messages')
                    .update({ lu_le: new Date().toISOString() })
                    .eq('expediteur_id', otherId).eq('destinataire_id', userId).is('lu_le', null);
                if (markError) throw markError;
                const data = await getData(admin.from('messages').select('*')
                    .or(`and(expediteur_id.eq.${userId},destinataire_id.eq.${otherId}),and(expediteur_id.eq.${otherId},destinataire_id.eq.${userId})`)
                    .order('id', { ascending: false }).limit(100));
                return json(data.reverse().map((item: any) => ({
                    id: item.id,
                    contenu: item.contenu,
                    de_moi: item.expediteur_id === userId,
                    created_at: item.created_at,
                })));
            }
            if (method === 'POST') {
                if (!String(body.contenu ?? '').trim() || String(body.contenu).length > 2000) {
                    return fail('Le message doit contenir entre 1 et 2000 caractères.', 422);
                }
                const data = await getData(admin.from('messages').insert({
                    expediteur_id: userId,
                    destinataire_id: otherId,
                    contenu: body.contenu,
                }).select('*').single());
                return json({ message: { id: data.id, contenu: data.contenu, de_moi: true, created_at: data.created_at } }, 201);
            }
        }

        if (method === 'PUT' && path === '/etudiant/profil') {
            requireRole('etudiant', 'delegue');
            const fields = ['universite', 'filiere', 'classe_nom', 'telephone', 'visualisation_parentale', 'mascotte_id'];
            const changes = Object.fromEntries(Object.entries(body).filter(([key]) => fields.includes(key)));
            const { data, error } = await admin.from('utilisateurs').update(changes).eq('id', userId).select('*').single();
            if (error) throw error;
            return json({ message: 'Profil mis à jour', utilisateur: formatProfile(data) });
        }

        if (method === 'GET' && path === '/etudiant/mascottes') {
            requireRole('etudiant', 'delegue');
            // Return the mascot catalog from the client config (mirrored here for API consistency)
            const mascots = [
                {
                    id: 'default-robot',
                    name: 'Wiico',
                    description: 'Le robot bienveillant original — toujours prêt à t\'aider.',
                    modelPath: '/models/mascot.glb',
                    previewImage: '/models/previews/wiico.png',
                    animations: { idle: 'Idle', speak: 'Wave', happy: 'ThumbsUp', dance: 'Dance' },
                    cameraOrbit: '0deg 82deg 220%',
                    scale: 1.0,
                    palettes: {
                        dark: { main: [0.39, 0.4, 0.95, 1], grey: [0.42, 0.48, 0.62, 1] },
                        light: { main: [0.31, 0.27, 0.86, 1], grey: [0.76, 0.82, 0.93, 1] },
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
                    animations: { idle: 'Idle', speak: 'Speak', happy: 'Happy', dance: 'Dance' },
                    cameraOrbit: '0deg 75deg 250%',
                    scale: 1.2,
                    palettes: {
                        dark: { main: [0.95, 0.45, 0.25, 1], grey: [0.65, 0.35, 0.25, 1] },
                        light: { main: [0.85, 0.35, 0.15, 1], grey: [0.75, 0.45, 0.35, 1] },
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
                    animations: { idle: 'Float', speak: 'Speak', happy: 'Clap', dance: 'Spin' },
                    cameraOrbit: '0deg 70deg 280%',
                    scale: 1.3,
                    palettes: {
                        dark: { main: [0.95, 0.75, 0.35, 1], grey: [0.85, 0.65, 0.85, 1] },
                        light: { main: [0.85, 0.65, 0.25, 1], grey: [0.75, 0.55, 0.75, 1] },
                    },
                    tags: ['anime', 'genshin', 'volant'],
                    featured: true,
                },
                {
                    id: 'slime-rimuru',
                    name: 'Rimuru',
                    description: 'Le slime tout-puissant — s\'adapte à toutes les situations.',
                    modelPath: '/models/slime-rimuru.glb',
                    previewImage: '/models/previews/slime-rimuru.png',
                    animations: { idle: 'Idle', speak: 'Speak', happy: 'Morph', dance: 'Transform' },
                    cameraOrbit: '0deg 80deg 240%',
                    scale: 1.1,
                    palettes: {
                        dark: { main: [0.35, 0.65, 0.95, 1], grey: [0.25, 0.45, 0.65, 1] },
                        light: { main: [0.25, 0.55, 0.85, 1], grey: [0.35, 0.55, 0.75, 1] },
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
                    animations: { idle: 'Sleep', speak: 'Meow', happy: 'Purr', dance: 'Zoomies' },
                    cameraOrbit: '0deg 85deg 220%',
                    scale: 1.0,
                    palettes: {
                        dark: { main: [0.95, 0.55, 0.75, 1], grey: [0.75, 0.45, 0.55, 1] },
                        light: { main: [0.85, 0.45, 0.65, 1], grey: [0.65, 0.35, 0.45, 1] },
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
                    animations: { idle: 'Idle', speak: 'Speak', happy: 'Wag', dance: 'Magic' },
                    cameraOrbit: '0deg 75deg 260%',
                    scale: 1.15,
                    palettes: {
                        dark: { main: [0.95, 0.65, 0.25, 1], grey: [0.75, 0.45, 0.25, 1] },
                        light: { main: [0.85, 0.55, 0.15, 1], grey: [0.65, 0.35, 0.15, 1] },
                    },
                    tags: ['anime', 'kitsune', 'mystique', 'renard'],
                    featured: false,
                },
            ];
            return json(mascots);
        }

        if (method === 'GET' && path === '/etudiant/qrcode') {
            requireRole('etudiant', 'delegue');
            let code = profile.code_qr;
            if (!code) {
                code = `WIICO-ETU-${crypto.randomUUID().replaceAll('-', '').toUpperCase()}`;
                const { error } = await admin.from('utilisateurs').update({ code_qr: code }).eq('id', userId);
                if (error) throw error;
            }
            return json({ qr_code: code });
        }
        if (method === 'POST' && path === '/presence/scanner') {
            requireRole('delegue', 'enseignant', 'admin');
            const { data, error } = await userClient.rpc('scanner_presence', {
                p_cours_id: Number(body.cours_id),
                p_qr_data: body.qr_data,
            });
            if (error) throw error;
            return json({ message: 'Présence enregistrée', etudiant: data });
        }
        if (method === 'GET' && /^\/cours\/\d+\/presences$/.test(path)) {
            requireRole('delegue', 'enseignant', 'admin');
            if (profile.role === 'enseignant') await requireCourseAssignment(admin, parts[1], userId);
            if (profile.role === 'delegue') await requireCourseMembership(admin, parts[1], userId);
            const data = await getData(admin.from('presences')
                .select('*, etudiant:utilisateurs!presences_etudiant_id_fkey(id, nom, prenom, email, matricule)')
                .eq('cours_id', parts[1]).order('heure_scan', { ascending: false, nullsFirst: false }));
            return json(data.map((row: any) => ({
                ...row,
                etudiant: row.etudiant ? formatProfile(row.etudiant) : null,
            })));
        }
        if (method === 'POST' && /^\/cours\/\d+\/absents$/.test(path)) {
            requireRole('delegue', 'enseignant', 'admin');
            const { data, error } = await userClient.rpc('marquer_absents', { p_cours_id: Number(parts[1]) });
            if (error) throw error;
            return json({ message: `${data} étudiant(s) marqué(s) absent(s)` });
        }

        return fail('Route Supabase inconnue.', 404);
    } catch (error) {
        const status = Number((error as any)?.status) || 400;
        const message = (error as any)?.message || 'Une erreur est survenue.';
        return fail(message, status);
    }
});

function formatProfile(profile: any) {
    if (!profile) return profile;
    return { ...profile, nom_complet: `${profile.prenom ?? ''} ${profile.nom ?? ''}`.trim() };
}

async function requireCourseAssignment(client: any, courseId: number, teacherId: number) {
    const { data: course, error: courseError } = await client.from('cours')
        .select('matiere_id, classe_id').eq('id', courseId).maybeSingle();
    if (courseError) throw courseError;
    if (!course) throw Object.assign(new Error('Cours introuvable.'), { status: 404 });

    const { data: assignment, error: assignmentError } = await client.from('assignations')
        .select('id').eq('enseignant_id', teacherId)
        .eq('matiere_id', course.matiere_id).eq('classe_id', course.classe_id).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw Object.assign(new Error('Cette matière n’est pas assignée à cet enseignant pour cette classe.'), { status: 403 });
}

async function requireCourseMembership(client: any, courseId: number, studentId: number) {
    const { data: course, error: courseError } = await client.from('cours')
        .select('classe_id').eq('id', courseId).maybeSingle();
    if (courseError) throw courseError;
    if (!course) throw Object.assign(new Error('Cours introuvable.'), { status: 404 });

    const { data: membership, error: membershipError } = await client.from('etudiant_classe')
        .select('id').eq('etudiant_id', studentId).eq('classe_id', course.classe_id).maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) throw Object.assign(new Error('Accès interdit.'), { status: 403 });
}

async function getStudentIdsForClasses(client: any, classIds: number[]) {
    const { data, error } = await client.from('etudiant_classe').select('etudiant_id').in('classe_id', classIds);
    if (error) throw error;
    return [...new Set(data.map((item: any) => item.etudiant_id))];
}
