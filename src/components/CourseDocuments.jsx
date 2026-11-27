import { useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import Icon from './Icon';
import { courseDocuments, uploadCourseDocument } from '../services/api';
import { convertDocxToHtml, convertPdfToHtml } from '../utils/courseDocuments';
import './CourseDocuments.css';

function CourseDocuments({ courseId, readOnly = false, onInsertIntoPlan }) {
    const inputRef = useRef(null);
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [reading, setReading] = useState(null);
    const [readerContent, setReaderContent] = useState(null);

    const loadDocuments = async () => {
        setLoading(true);
        try {
            const response = await courseDocuments.lister(courseId);
            setDocuments(response.data);
        } catch (loadError) {
            setError(loadError.response?.data?.erreur || loadError.message || 'Impossible de charger les documents.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadDocuments();
        // The document list belongs to the selected course.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courseId]);

    const upload = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError('');
        setBusy(true);
        try {
            const document = await uploadCourseDocument(courseId, file);
            setDocuments(current => [document, ...current]);
        } catch (uploadError) {
            setError(uploadError.response?.data?.erreur || uploadError.message || 'Le document n’a pas pu être importé.');
        } finally {
            setBusy(false);
        }
    };

    const openDocument = async (document) => {
        setReading(document);
        setReaderContent(null);
        setError('');
        try {
            const { data } = await courseDocuments.url(courseId, document.id);
            if (document.mime_type === 'application/pdf') {
                setReaderContent({ type: 'pdf', url: data.signed_url });
                return;
            }
            const response = await fetch(data.signed_url);
            if (!response.ok) throw new Error('Impossible de télécharger le document pour le lire.');
            const html = await convertDocxToHtml(await response.blob());
            setReaderContent({ type: 'docx', html: DOMPurify.sanitize(html) });
        } catch (readError) {
            setError(readError.response?.data?.erreur || readError.message || 'Impossible d’ouvrir ce document.');
            setReading(null);
        }
    };

    const insertIntoPlan = async (document) => {
        setBusy(true);
        setError('');
        try {
            const { data } = await courseDocuments.url(courseId, document.id);
            const response = await fetch(data.signed_url);
            if (!response.ok) throw new Error('Impossible de télécharger le document pour le modifier.');
            const file = new File([await response.blob()], document.file_name, { type: document.mime_type });
            const html = document.mime_type === 'application/pdf'
                ? await convertPdfToHtml(file)
                : await convertDocxToHtml(file);
            onInsertIntoPlan?.(DOMPurify.sanitize(html));
        } catch (insertError) {
            setError(insertError.response?.data?.erreur || insertError.message || 'Impossible d’insérer le document dans le plan.');
        } finally {
            setBusy(false);
        }
    };

    const removeDocument = async (document) => {
        if (!window.confirm(`Supprimer « ${document.file_name} » ?`)) return;
        setBusy(true);
        setError('');
        try {
            await courseDocuments.supprimer(courseId, document.id);
            setDocuments(current => current.filter(item => item.id !== document.id));
        } catch (deleteError) {
            setError(deleteError.response?.data?.erreur || deleteError.message || 'Impossible de supprimer ce document.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <section className="course-documents">
                <div className="course-documents-heading">
                    <div>
                        <h3>Documents du cours</h3>
                        <p>PDF ou Word (.docx), 15 Mo maximum par fichier.</p>
                    </div>
                    {!readOnly && (
                        <>
                            <input
                                ref={inputRef}
                                type="file"
                                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                onChange={upload}
                                hidden
                            />
                            <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={busy}
                                onClick={() => inputRef.current?.click()}
                            >
                                <Icon name="upload-cloud" size={16} />
                                {busy ? 'Import…' : 'Importer'}
                            </button>
                        </>
                    )}
                </div>
                {error && <p className="course-documents-error" role="alert">{error}</p>}
                {loading ? (
                    <p className="course-documents-empty">Chargement des documents…</p>
                ) : documents.length ? (
                    <ul className="course-documents-list">
                        {documents.map(document => (
                            <li key={document.id}>
                                <span className="course-document-icon"><Icon name="file-text" size={17} /></span>
                                <span className="course-document-name" title={document.file_name}>{document.file_name}</span>
                                <button type="button" className="btn btn-ghost course-document-action" onClick={() => openDocument(document)}>
                                    Lire
                                </button>
                                {!readOnly && onInsertIntoPlan && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost course-document-action"
                                        disabled={busy}
                                        onClick={() => insertIntoPlan(document)}
                                    >
                                        Modifier dans le plan
                                    </button>
                                )}
                                {!readOnly && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost course-document-action"
                                        aria-label={`Supprimer ${document.file_name}`}
                                        disabled={busy}
                                        onClick={() => removeDocument(document)}
                                    >
                                        <Icon name="trash" size={15} />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="course-documents-empty">Aucun document ajouté à ce cours.</p>
                )}
            </section>

            {reading && (
                <div className="document-reader-backdrop" role="presentation" onClick={() => setReading(null)}>
                    <section
                        className="document-reader"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Lecture de ${reading.file_name}`}
                        onClick={event => event.stopPropagation()}
                    >
                        <header>
                            <strong>{reading.file_name}</strong>
                            <button type="button" className="btn btn-ghost" onClick={() => setReading(null)} aria-label="Fermer la lecture">
                                <Icon name="x" size={20} />
                            </button>
                        </header>
                        {!readerContent ? (
                            <p className="course-documents-empty">Ouverture du document…</p>
                        ) : readerContent.type === 'pdf' ? (
                            <iframe title={reading.file_name} src={readerContent.url} />
                        ) : (
                            <article className="document-reader-word" dangerouslySetInnerHTML={{ __html: readerContent.html }} />
                        )}
                    </section>
                </div>
            )}
        </>
    );
}

export default CourseDocuments;
