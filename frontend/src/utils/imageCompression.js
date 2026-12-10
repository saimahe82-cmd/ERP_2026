// Browser-side image compression before an image is stored as a base64 data URL.
// Keeping each image under ~900 KB avoids the backend's 1 MB JSON body limit and
// stops large phone photos from silently failing to save.

const MAX_DIMENSION = 1200;
const INITIAL_QUALITY = 0.75;
const MIN_QUALITY = 0.35;
const MAX_BYTES = 900 * 1024;

function dataUrlBytes(dataUrl) {
    if (!dataUrl) return 0;
    const comma = dataUrl.indexOf(',');
    const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    return Math.floor((base64.length * 3) / 4);
}

function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
        reader.readAsDataURL(file);
    });
}

/**
 * Returns a compressed JPEG data URL for image files, or the original data URL
 * for PDFs/non-images (those never go through canvas).
 */
export async function fileToCompressedDataUrl(file, options = {}) {
    if (!file) throw new Error('No file selected.');

    const maxDimension = options.maxDimension || MAX_DIMENSION;
    const maxBytes = options.maxBytes || MAX_BYTES;

    if (!/^image\//i.test(file.type) || /svg/i.test(file.type)) {
        return readAsDataUrl(file);
    }

    const original = await readAsDataUrl(file);

    const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Could not open the image. Please try another file.'));
        image.src = original;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    let width = Math.max(1, Math.round(img.width * scale));
    let height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const draw = (w, h) => {
        canvas.width = w;
        canvas.height = h;
        // JPEG has no alpha: flatten transparent backgrounds to white.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
    };

    draw(width, height);
    let dataUrl = canvas.toDataURL('image/jpeg', INITIAL_QUALITY);

    for (let q = INITIAL_QUALITY; q > MIN_QUALITY && dataUrlBytes(dataUrl) > maxBytes; q -= 0.1) {
        dataUrl = canvas.toDataURL('image/jpeg', q);
    }

    if (dataUrlBytes(dataUrl) > maxBytes) {
        const factor = Math.sqrt(maxBytes / dataUrlBytes(dataUrl));
        width = Math.max(1, Math.round(width * factor));
        height = Math.max(1, Math.round(height * factor));
        draw(width, height);
        dataUrl = canvas.toDataURL('image/jpeg', MIN_QUALITY);
    }

    return dataUrl;
}

export default fileToCompressedDataUrl;
