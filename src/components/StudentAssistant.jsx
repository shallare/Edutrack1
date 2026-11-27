import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';
import Bot3DAvatar from './Bot3DAvatar';
import { courseDocuments, mahou, mesCours } from '../services/api';
import { extractDocumentText } from '../utils/courseDocuments';
import './StudentAssistant.css';

const INITIAL_MESSAGE = {
    role: 'assistant',
    content: 'Bonjour ! Je suis MAHOU. Choisis un cours pour que je t’aide à le résumer, à réviser ou à créer un quiz.',
};

function getCourseText(course) {
    const parser = new DOMParser();
    const content = parser.parseFromString(course?.contenu || '', 'text/html').body.textContent || '';
    return [course?.titre, course?.description, content].filter(Boolean).join('\n').trim().slice(0, 6000);
}

function StudentAssistant() {
    const navigate = useNavigate();
    const [courses, setCourses] = useState([]);

    // Récupérer l'utilisateur depuis localStorage pour connaître sa mascotte
    // eslint-disable-next-line no-unused-vars
    const [user, setUser] = useState(() => {
        try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
    });

    // Écouter les mises à jour de l'utilisateur (changement de mascotte, etc.)
    useEffect(() => {
        const onStorage = (e) => {
            if (e.key === 'user' && e.newValue) {
                try { setUser(JSON.parse(e.newValue)); } catch {}
            }
        };
        const onUserUpdate = (e) => {
            if (e.detail?.user) setUser(e.detail.user);
        };
        window.addEventListener('storage', onStorage);
        window.addEventListener('user:updated', onUserUpdate);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('user:updated', onUserUpdate);
        };
    }, []);
    const [courseId, setCourseId] = useState('');
    const [documents, setDocuments] = useState([]);
    const [documentId, setDocumentId] = useState('');
    const [messages, setMessages] = useState([INITIAL_MESSAGE]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [pendingAction, setPendingAction] = useState(null);
    const [open, setOpen] = useState(false);
    const messagesRef = useRef(null);

    const selectedCourse = useMemo(
        () => courses.find(course => String(course.id) === String(courseId)),
        [courses, courseId],
    );

    useEffect(() => {
        let mounted = true;
        mesCours.lister()
            .then(({ data }) => {
                if (!mounted) return;
                setCourses(data);
                if (data.length) setCourseId(String(data[0].id));
            })
            .catch(loadError => {
                if (mounted) setError(loadError.response?.data?.erreur || 'Impossible de charger vos cours pour MAHOU.');
            });
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        if (!courseId) {
            setDocuments([]);
            setDocumentId('');
            return undefined;
        }
        let mounted = true;
        setDocuments([]);
        setDocumentId('');
        courseDocuments.lister(courseId)
            .then(({ data }) => {
                if (mounted) {
                    setDocuments(data);
                    setDocumentId(data.length ? String(data[0].id) : '');
                }
            })
            .catch(loadError => {
                if (mounted) setError(loadError.response?.data?.erreur || 'Impossible de charger les documents du cours.');
            });
        return () => { mounted = false; };
    }, [courseId]);

    useEffect(() => {
        if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }, [messages, loading]);

    const send = async (prompt = input) => {
        const content = prompt.trim();
        if (!content || loading) return;
        setInput('');
        setError('');
        setLoading(true);
        const nextMessages = [...messages, { role: 'user', content }].slice(-12);
        setMessages(nextMessages);

        try {
            let courseContext = getCourseText(selectedCourse);
            const selectedDocument = documents.find(document => document.id === documentId);
            if (selectedDocument) {
                const { data } = await courseDocuments.url(courseId, selectedDocument.id);
                const response = await fetch(data.signed_url);
                if (!response.ok) throw new Error('Impossible de lire le document sélectionné.');
                const file = new File([await response.blob()], selectedDocument.file_name, { type: selectedDocument.mime_type });
                const documentText = await extractDocumentText(file);
                courseContext = `${courseContext}\n\nDocument ${selectedDocument.file_name} :\n${documentText}`.slice(0, 12000);
            }
            const { data } = await mahou.chat({
                messages: nextMessages,
                courseTitle: selectedCourse?.titre || '',
                courseContext,
            });
            setMessages(current => [...current, { role: 'assistant', content: data.answer }].slice(-12));
            if (data.actionProposal) {
                const exactMatch = courses.filter(course =>
                    course.titre.trim().toLocaleLowerCase() === data.actionProposal.course_title?.trim().toLocaleLowerCase()
                );
                setPendingAction({
                    ...data.actionProposal,
                    selectedCourseId: data.actionProposal.course_id
                        ? String(data.actionProposal.course_id)
                        : exactMatch.length === 1 ? String(exactMatch[0].id) : '',
                });
            }
        } catch (sendError) {
            setError(sendError.response?.data?.erreur || sendError.message || 'MAHOU n’a pas pu répondre. Réessayez.');
        } finally {
            setLoading(false);
        }
    };

    const confirmAction = async () => {
        if (!pendingAction || loading) return;
        if (pendingAction.type === 'record_grades' && !pendingAction.selectedCourseId) return;
        setLoading(true);
        setError('');
        try {
            const payload = pendingAction.type === 'record_grades'
                ? {
                    type: pendingAction.type,
                    course_id: Number(pendingAction.selectedCourseId),
                    grades: pendingAction.grades,
                }
                : {
                    type: pendingAction.type,
                    title: pendingAction.title,
                    description: pendingAction.description,
                };
            const { data } = await mahou.executeAction(payload);
            if (pendingAction.type === 'create_course') {
                const { data: latestCourses } = await mesCours.lister();
                setCourses(latestCourses);
                const createdCourse = data.cours;
                setCourseId(String(createdCourse.id));
                navigate(`/etudiant/cours/editeur?id=${createdCourse.id}`);
                setMessages(current => [...current, {
                    role: 'assistant',
                    content: `Le cours « ${createdCourse.titre} » a été créé et ouvert dans ton plan d’étude.`,
                }].slice(-12));
            } else {
                setMessages(current => [...current, {
                    role: 'assistant',
                    content: `Les notes ont été enregistrées pour « ${data.cours.titre} ».`,
                }].slice(-12));
            }
            setPendingAction(null);
        } catch (actionError) {
            setError(actionError.response?.data?.erreur || actionError.message || 'Impossible d’exécuter cette action.');
        } finally {
            setLoading(false);
        }
    };

    const startPrompt = (kind) => {
        const prompt = kind === 'summary'
            ? 'Résume ce cours avec les notions essentielles, les définitions et les points à mémoriser.'
            : 'Crée un quiz de 8 questions sur ce cours, puis donne le corrigé expliqué à la fin.';
        send(prompt);
    };

    return (
        <div className="student-assistant-root">
            <button
                type="button"
                className="mahou-launcher"
                onClick={() => setOpen(true)}
                aria-label="Ouvrir la discussion avec MAHOU"
            >
                <Icon name="message-circle" size={23} />
                <span>MAHOU</span>
            </button>
            <aside className={`mahou-panel${open ? ' mahou-panel-open' : ''}`} aria-label="Assistant MAHOU">
                <header className="mahou-header">
                    <Bot3DAvatar mascotId="default-robot" size={42} talking={loading} />
                    <div>
                        <strong>MAHOU</strong>
                        <span>Ton assistant d’étude</span>
                    </div>
                    <button className="mahou-close" type="button" onClick={() => setOpen(false)} aria-label="Fermer MAHOU">
                        <Icon name="x" size={20} />
                    </button>
                </header>

                <div className="mahou-context">
                    <label htmlFor="mahou-course">Cours</label>
                    <select id="mahou-course" value={courseId} onChange={event => setCourseId(event.target.value)}>
                        <option value="">Aucun cours</option>
                        {courses.map(course => <option key={course.id} value={course.id}>{course.titre}</option>)}
                    </select>
                    <label htmlFor="mahou-document">Document à utiliser</label>
                    <select
                        id="mahou-document"
                        value={documentId}
                        onChange={event => setDocumentId(event.target.value)}
                        disabled={!documents.length}
                    >
                        <option value="">Notes du cours</option>
                        {documents.map(document => <option key={document.id} value={document.id}>{document.file_name}</option>)}
                    </select>
                    <div className="mahou-quick-actions">
                        <button type="button" onClick={() => startPrompt('summary')} disabled={!selectedCourse || loading}>Résumer</button>
                        <button type="button" onClick={() => startPrompt('quiz')} disabled={!selectedCourse || loading}>Créer un quiz</button>
                    </div>
                </div>

                <div className="mahou-messages" ref={messagesRef} aria-live="polite">
                    {messages.map((message, index) => (
                        <div key={`${index}-${message.role}`} className={`mahou-message mahou-message-${message.role}`}>
                            {message.content}
                        </div>
                    ))}
                    {loading && <div className="mahou-message mahou-message-assistant">MAHOU réfléchit…</div>}
                </div>
                {error && <p className="mahou-error" role="alert">{error}</p>}
                {pendingAction && (
                    <section className="mahou-action-proposal" aria-label="Confirmation d’action">
                        {pendingAction.type === 'create_course' ? (
                            <>
                                <strong>Créer un cours ?</strong>
                                <span>{pendingAction.title}</span>
                                {pendingAction.description && <small>{pendingAction.description}</small>}
                            </>
                        ) : (
                            <>
                                <strong>Enregistrer ces notes ?</strong>
                                <select
                                    aria-label="Cours cible des notes"
                                    value={pendingAction.selectedCourseId}
                                    onChange={event => setPendingAction(current => ({ ...current, selectedCourseId: event.target.value }))}
                                >
                                    <option value="">Choisir le cours cible</option>
                                    {courses.map(course => <option key={course.id} value={course.id}>{course.titre}</option>)}
                                </select>
                                <ul>
                                    {pendingAction.grades.map((grade, index) => (
                                        <li key={`${grade.type}-${index}`}>
                                            {grade.type === 'interrogation' ? 'Interrogation' : 'Devoir'} : {grade.score}/20
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                        <div>
                            <button
                                type="button"
                                disabled={loading || (pendingAction.type === 'record_grades' && !pendingAction.selectedCourseId)}
                                onClick={confirmAction}
                            >
                                {loading ? 'Enregistrement…' : 'Confirmer'}
                            </button>
                            <button type="button" disabled={loading} onClick={() => setPendingAction(null)}>Annuler</button>
                        </div>
                    </section>
                )}
                <form className="mahou-compose" onSubmit={event => { event.preventDefault(); send(); }}>
                    <textarea
                        value={input}
                        onChange={event => setInput(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                                event.preventDefault();
                                send();
                            }
                        }}
                        maxLength={4000}
                        disabled={Boolean(pendingAction)}
                        placeholder="Pose une question à MAHOU…"
                        aria-label="Message pour MAHOU"
                    />
                    <button type="submit" disabled={loading || !input.trim()} aria-label="Envoyer le message">
                        <Icon name="send" size={17} />
                    </button>
                </form>
            </aside>
        </div>
    );
}

export default StudentAssistant;
