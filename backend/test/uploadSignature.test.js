const test = require('node:test');
const assert = require('node:assert/strict');
const { identifyFileType, isSignatureAllowedForExtension } = require('../middleware/upload');

const pdf = Buffer.from('%PDF-1.7\n% test\n');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
const gif = Buffer.from('GIF89a......', 'latin1');
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);

test('recognises the allowed signatures', () => {
    assert.equal(identifyFileType(pdf), 'pdf');
    assert.equal(identifyFileType(jpeg), 'jpeg');
    assert.equal(identifyFileType(png), 'png');
    assert.equal(identifyFileType(gif), 'gif');
    assert.equal(identifyFileType(webp), 'webp');
});

test('accepts content whose extension agrees with the bytes', () => {
    assert.equal(isSignatureAllowedForExtension(pdf, 'order-copy.pdf'), true);
    assert.equal(isSignatureAllowedForExtension(jpeg, 'scan.JPG'), true);
    assert.equal(isSignatureAllowedForExtension(png, 'photo.png'), true);
    assert.equal(isSignatureAllowedForExtension(gif, 'anim.gif'), true);
    assert.equal(isSignatureAllowedForExtension(webp, 'img.webp'), true);
});

test('rejects scripts, HTML and executables disguised as images', () => {
    assert.equal(identifyFileType(Buffer.from('<html><script>alert(1)</script>')), null);
    assert.equal(identifyFileType(Buffer.from('MZ\x90\x00')), null);
    assert.equal(identifyFileType(Buffer.from('<?php echo 1; ?>')), null);
    assert.equal(isSignatureAllowedForExtension(Buffer.from('<html>'), 'payload.jpg'), false);
});

test('rejects a valid file whose extension lies about its type', () => {
    assert.equal(isSignatureAllowedForExtension(pdf, 'payload.jpg'), false);
    assert.equal(isSignatureAllowedForExtension(jpeg, 'payload.pdf'), false);
});
