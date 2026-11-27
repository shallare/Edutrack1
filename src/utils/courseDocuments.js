import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import mammoth from 'mammoth/mammoth.browser';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
).toString();

const MAX_EXTRACTED_CHARACTERS = 16000;

export async function extractDocumentText(file) {
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension === 'pdf') {
        const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        const pages = [];
        let length = 0;
        try {
            for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 60); pageNumber += 1) {
                const page = await pdf.getPage(pageNumber);
                const content = await page.getTextContent();
                const text = content.items
                    .map(item => ('str' in item ? item.str : ''))
                    .join(' ')
                    .trim();
                if (!text) continue;
                pages.push(text.slice(0, MAX_EXTRACTED_CHARACTERS - length));
                length += text.length;
                if (length >= MAX_EXTRACTED_CHARACTERS) break;
            }
        } finally {
            await pdf.destroy();
        }
        const result = pages.join('\n').slice(0, MAX_EXTRACTED_CHARACTERS).trim();
        if (!result) throw new Error('Ce PDF ne contient pas de texte sélectionnable.');
        return result;
    }

    if (extension === 'docx') {
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        const text = result.value.trim().slice(0, MAX_EXTRACTED_CHARACTERS);
        if (!text) throw new Error('Ce document Word ne contient pas de texte.');
        return text;
    }

    throw new Error('Ce format de document ne peut pas être lu.');
}

export async function convertDocxToHtml(file) {
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return result.value;
}

export async function convertPdfToHtml(file) {
    const text = await extractDocumentText(file);
    return text.split(/\n+/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => `<p>${line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p>`)
        .join('');
}
