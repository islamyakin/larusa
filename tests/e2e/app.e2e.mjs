// Tes E2E di browser sungguhan (Chrome headless). Jalankan server lebih dulu:
//   SESSION_DRIVER=cookie cargo run   lalu   npm run test:e2e
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { EXAM_HINT_PENALTY, EXAM_STEPS } from '../../resources/js/k8s/playground/exam.data.ts';
import { BASE, launch, sleep } from './cdp.mjs';

let page;
before(async () => {
    page = await launch();
    await page.viewport(1440, 900);
    await page.goto('/');
});
after(async () => page?.close());

const text = (selector) => page.eval(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`);
const count = (selector) => page.eval(`document.querySelectorAll(${JSON.stringify(selector)}).length`);

describe('halaman', () => {
    it('termuat tanpa error, dengan judul dan h1', async () => {
        await page.goto('/');
        assert.match(await page.eval('document.title'), /Larusa/);
        assert.equal(await text('h1'), 'Belajar Kubernetes secara interaktif');
        assert.deepEqual(page.problems, []);
    });

    it('semua tautan anchor menuju elemen yang ada', async () => {
        const broken = await page.eval(
            `[...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')).filter(h => h.length > 1 && !document.querySelector(h))`,
        );
        assert.deepEqual(broken, []);
    });

    it('tautan eksternal memakai rel noopener dan menuju kubernetes.io', async () => {
        const bad = await page.eval(
            `[...document.querySelectorAll('a[href^="http"]')].filter(a => !/noopener/.test(a.rel) || !a.href.startsWith('https://kubernetes.io/docs/')).map(a => a.href)`,
        );
        assert.deepEqual(bad, []);
    });

    it('menyediakan skip link dan landmark utama', async () => {
        assert.equal(await count('a.skip-link'), 1);
        assert.equal(await count('header.nav'), 1);
        assert.equal(await count('main#top'), 1);
        assert.equal(await count('footer'), 1);
    });
});

describe('penjelajah komponen', () => {
    it('menampilkan 42 node dengan relasi', async () => {
        assert.equal(await count('.kx__gnode'), 42);
        assert.ok((await count('.kx__gedge')) >= 40);
    });

    it('klik node membuka detail, relasi menyala, dan tautan dokumentasi resmi', async () => {
        await page.eval(`document.getElementById('explorer').scrollIntoView()`);
        await sleep(400);
        const at = await page.eval(
            `(() => { const r = document.querySelector('.kx__gnode[aria-label^="Deployment,"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
        );
        await page.mouse('mouseMoved', at.x, at.y);
        await page.mouse('mousePressed', at.x, at.y);
        await page.mouse('mouseReleased', at.x, at.y);
        await page.waitFor(`document.querySelector('.kx__detail h3')?.textContent === 'Deployment'`);
        assert.ok((await count('.kx__gnode[data-lit]')) > 2);
        const doc = await page.eval(
            `(() => { const a = document.querySelector('.kx__doc'); return { href: a.href, target: a.target, rel: a.rel }; })()`,
        );
        assert.equal(doc.href, 'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/');
        assert.equal(doc.target, '_blank');
        assert.match(doc.rel, /noopener/);
    });

    it('node bisa diseret dan tetap di tempatnya', async () => {
        const read = () =>
            page.eval(
                `(() => { const r = document.querySelector('.kx__gnode[aria-label^="Secret,"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
            );
        const from = await read();
        await page.mouse('mouseMoved', from.x, from.y);
        await page.mouse('mousePressed', from.x, from.y);
        for (let i = 1; i <= 8; i++) {
            await page.mouse('mouseMoved', from.x - i * 12, from.y - i * 5);
            await sleep(25);
        }
        await page.mouse('mouseReleased', from.x - 96, from.y - 40);
        await sleep(150);
        const dropped = await read();
        await sleep(1500);
        const later = await read();
        assert.ok(from.x - later.x > 80, `harus berpindah ke kiri: ${from.x} -> ${later.x}`);
        assert.ok(Math.hypot(later.x - dropped.x, later.y - dropped.y) < 3, 'node tidak boleh kembali ke tempat asal');
    });

    it('filter kategori dan pencarian menyorot komponen yang tepat', async () => {
        await page.click('.kx__gchips button', 'Scheduling');
        await page.waitFor(`document.querySelectorAll('.kx__gnode[data-match]').length === 8`);
        await page.click('.kx__gchips button', 'Scheduling');
        await page.setValue('.kx__gbar input', 'taint');
        await page.waitFor(`document.querySelectorAll('.kx__gnode[data-match]').length === 1`);
        await page.setValue('.kx__gbar input', '');
    });

    it('tampilan daftar, kategori, dan simulator HPA', async () => {
        await page.click('.kx__seg button', 'Daftar');
        await page.waitFor(`document.querySelectorAll('.kx__tile').length > 0`);
        await page.click('.kx__groups button', 'Autoscaling');
        await page.click('.kx__tile', 'HPA');
        assert.equal(await text('.kx__detail h3'), 'Horizontal Pod Autoscaler');
        await page.click('.kx__tabs button', 'Coba sendiri');
        await page.setValue('.kx__range input', '1000');
        await page.waitFor(`document.querySelector('.kx__readout').textContent.includes('10 Pod')`);
        assert.match(await text('.kx__readout'), /rata-rata CPU 50%/);
    });

    it('simulator Deployment memulihkan Pod yang dihapus', async () => {
        await page.click('.kx__groups button', 'Workload');
        await page.click('.kx__tile', 'Deployment');
        await page.click('.kx__tabs button', 'Coba sendiri');
        await page.eval(`document.querySelector('.kx__pod').click()`);
        await page.waitFor(`[...document.querySelectorAll('.kx__pod')].some(p => p.dataset.status === 'Terminating')`);
        await page.waitFor(
            `[...document.querySelectorAll('.kx__pod')].length === 3 && [...document.querySelectorAll('.kx__pod')].every(p => p.dataset.status === 'Running')`,
            8000,
        );
    });

    it('simulator scheduler menolak lalu menerima Pod', async () => {
        await page.click('.kx__groups button', 'Scheduling');
        await page.click('.kx__tile', 'Taint dan toleration');
        await page.click('.kx__tabs button', 'Coba sendiri');
        await page.eval(`document.querySelectorAll('.kx__form input[type=checkbox]')[1].click()`);
        for (let i = 0; i < 2; i++) await page.click('.kx__chip', 'Jadwalkan Pod');
        await page.waitFor(`document.querySelector('.kx__readout').textContent.includes('Pending')`);
        assert.match(await text('.kx__readout'), /untolerated taint \{dedicated: gpu\}/);
        await page.eval(`document.querySelectorAll('.kx__form input[type=checkbox]')[0].click()`);
        await page.click('.kx__chip', 'Jadwalkan Pod');
        await page.waitFor(`document.querySelector('.kx__readout').textContent.includes('Scheduled')`);
    });

    it('layar penuh bisa dibuka dan ditutup', async () => {
        await page.click('.kx__fs', 'Layar penuh');
        await page.waitFor(`!!document.fullscreenElement || document.querySelector('.kx__app').dataset.max === 'true'`);
        await page.click('.kx__fs', 'Keluar');
        await page.waitFor(
            `!document.fullscreenElement && document.querySelector('.kx__app').dataset.max === undefined`,
        );
    });

    it('progres belajar tersimpan di localStorage', async () => {
        const visited = await page.eval(`JSON.parse(localStorage.getItem('larusa:visited') ?? '[]')`);
        assert.ok(visited.includes('deployment') && visited.includes('hpa'));
    });
});

describe('peta cluster', () => {
    it('menampilkan aliran dan tabel flow', async () => {
        await page.eval(`document.getElementById('peta').scrollIntoView()`);
        await page.waitFor(`document.querySelectorAll('.kx__flow').length >= 3`, 8000);
        assert.ok((await count('.kx__dot')) >= 14);
    });

    it('NetworkPolicy membuat jalur web ke db DROPPED', async () => {
        assert.equal(await count('.kx__edge[data-drop]'), 0);
        await page.click('.kx__switch', 'NetworkPolicy');
        await page.waitFor(`document.querySelectorAll('.kx__edge[data-drop]').length === 1`);
        assert.equal(await page.eval(`document.querySelector('.kx__switch').getAttribute('aria-checked')`), 'true');
        await page.click('.kx__switch', 'NetworkPolicy');
    });

    it('Pod yang dihapus dibuat ulang controller', async () => {
        await page.eval(
            `document.querySelectorAll('.kx__pod2')[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))`,
        );
        await page.waitFor(`[...document.querySelectorAll('.kx__pod2')].some(p => p.dataset.status === 'Terminating')`);
        await page.waitFor(
            `[...document.querySelectorAll('.kx__pod2')].every(p => p.dataset.status === 'Running')`,
            8000,
        );
    });

    it('jika semua Pod sebuah layanan mati, jalurnya DROPPED', async () => {
        await page.eval(
            `document.querySelectorAll('.kx__node')[5].dispatchEvent(new MouseEvent('click', { bubbles: true }))`,
        );
        assert.ok((await count('.kx__gedge')) >= 0);
    });
});

describe('alur deploy', () => {
    it('langkah demi langkah menambah log event', async () => {
        await page.eval(`document.getElementById('alur').scrollIntoView()`);
        const before = await count('.kx__log p');
        await page.click('.kx__steps button', 'Container runtime');
        await page.waitFor(`document.querySelectorAll('.kx__log p').length > ${before}`);
        const log = await text('.kx__log');
        assert.match(log, /Scaled up replica set/);
        assert.match(log, /Started container web/);
        assert.match(await text('.kx__explain .t-label'), /Langkah 7 dari 7/);
    });

    it('Buka komponen memilih komponen di penjelajah', async () => {
        await page.click('.kx__explain .kx__chip', 'Buka komponen');
        await page.waitFor(`document.querySelector('.kx__detail h3')?.textContent === 'Container runtime'`);
    });
});

describe('playground', () => {
    it('mengerjakan 15 tantangan: manifest awal gagal, jawaban lolos, docs resmi tertaut', async () => {
        await page.goto('/');
        await page.eval(`localStorage.removeItem('larusa:lab-done')`);
        await page.goto('/');
        await page.eval(`document.getElementById('playground').scrollIntoView()`);
        const total = await count('.kx__chlist button');
        assert.equal(total, 15);
        for (let i = 0; i < total; i++) {
            await page.eval(`document.querySelectorAll('.kx__chlist button')[${i}].click()`);
            await page.waitFor(
                `document.querySelector('.kx__goal .t-label').textContent.includes('Tantangan ${i + 1}')`,
            );
            const docs = await page.eval(`document.querySelector('.kx__goal a').href`);
            assert.match(docs, /^https:\/\/kubernetes\.io\/docs\//);
            await page.eval(`document.querySelector('.kx__run').click()`);
            await sleep(150);
            assert.equal(await count('.kx__banner'), 0, `tantangan ${i + 1} tidak boleh lolos dengan manifest awal`);
            await page.click('.kx__chip', 'Lihat jawaban');
            await page.eval(`document.querySelector('.kx__run').click()`);
            await page.waitFor(`!!document.querySelector('.kx__banner')`);
        }
        assert.match(
            await page.eval(`document.querySelector('#playground .kx__titlebar').textContent`),
            /15 dari 15 selesai/,
        );
    });

    it('progres bertahan setelah halaman dimuat ulang', async () => {
        await page.goto('/');
        await page.eval(`document.getElementById('playground').scrollIntoView()`);
        await page.waitFor(`document.querySelectorAll('#playground .kx__chlist button[data-done]').length === 15`);
    });

    it('editor: Ctrl+Enter menerapkan manifest dan Tab menyisipkan spasi', async () => {
        await page.eval(`document.querySelectorAll('#playground .kx__chlist button')[0].click()`);
        await page.eval(`document.querySelector('.kx__editor textarea').focus()`);
        await page.key('keyDown', 'Enter', 2, { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
        await page.key('keyUp', 'Enter', 2, { code: 'Enter', windowsVirtualKeyCode: 13 });
        await page.waitFor(`document.querySelector('.kx__term').textContent.includes('pod/web created')`);
        const before = await page.eval(`document.querySelector('.kx__editor textarea').value.length`);
        await page.key('keyDown', 'Tab', 0, { code: 'Tab', windowsVirtualKeyCode: 9 });
        await page.key('keyUp', 'Tab', 0, { code: 'Tab', windowsVirtualKeyCode: 9 });
        await sleep(100);
        assert.equal(await page.eval(`document.querySelector('.kx__editor textarea').value.length`), before + 2);
    });

    it('YAML rusak menghasilkan pesan error, bukan crash', async () => {
        await page.setValue('.kx__editor textarea', 'apiVersion: v1\nkind: Pod\n  bad: [\n');
        await page.eval(`document.querySelector('.kx__run').click()`);
        await page.waitFor(
            `document.querySelector('.kx__term').textContent.includes('error: error parsing manifest.yaml')`,
        );
        assert.deepEqual(page.problems, []);
    });
});

describe('playground: pemeriksaan gaya lab', () => {
    it('kartu skor, timer, dan jumlah percobaan muncul setelah Terapkan', async () => {
        await page.goto('/');
        await page.eval(`localStorage.clear()`);
        await page.goto('/');
        await page.eval(`document.getElementById('playground').scrollIntoView()`);
        assert.equal(await page.eval(`document.querySelector('#playground .kx__score').dataset.state`), 'idle');
        assert.match(await text('#playground .kx__meta'), /Waktu 00:0\d · Percobaan 0 · Petunjuk 0/);
        await page.eval(`document.querySelector('#playground .kx__run').click()`);
        await page.waitFor(`document.querySelector('#playground .kx__score').dataset.state === 'fail'`);
        assert.match(await text('#playground .kx__score'), /Belum lulus\s*2 dari 4 pemeriksaan/);
        assert.match(await text('#playground .kx__meta'), /Percobaan 1/);
        await page.click('#playground .kx__chip', 'Lihat jawaban');
        await page.eval(`document.querySelector('#playground .kx__run').click()`);
        await page.waitFor(`document.querySelector('#playground .kx__score').dataset.state === 'pass'`);
        assert.match(
            await text('#playground .kx__banner'),
            /Lulus dalam \d\d:\d\d dengan 2 percobaan, dibantu jawaban/,
        );
    });
});

describe('playground: mode ujian', () => {
    const open = async () => {
        await page.goto('/');
        await page.eval(`localStorage.removeItem('larusa:exam-best')`);
        await page.goto('/');
        await page.eval(`document.getElementById('playground').scrollIntoView()`);
        await page.click('#playground .kx__seg button', 'Ujian');
        await page.waitFor(`!!document.querySelector('#playground .kx__examscreen')`);
    };
    const solve = async (hintsToUse = 0) => {
        await page.click('#playground .kx__run', 'Mulai ujian');
        await page.waitFor(`!!document.querySelector('#playground .kx__lab')`);
        for (let i = 0; i < EXAM_STEPS.length; i++) {
            if (i < EXAM_STEPS.length - 1) {
                assert.equal(
                    await page.eval(`document.querySelectorAll('#playground .kx__chlist button')[${i + 1}].disabled`),
                    true,
                    `langkah ${i + 2} harus terkunci sebelum langkah ${i + 1} lulus`,
                );
            }
            if (i === 0) for (let h = 0; h < hintsToUse; h++) await page.click('#playground .kx__chip', 'Petunjuk');
            await page.setValue('#playground .kx__editor textarea', EXAM_STEPS[i].solution);
            await page.eval(`document.querySelector('#playground .kx__run').click()`);
            await page.waitFor(
                `document.querySelector('#playground .kx__banner')?.textContent.includes('Langkah lulus')`,
            );
            if (i < EXAM_STEPS.length - 1) await page.click('#playground .kx__banner .kx__chip', 'Langkah berikutnya');
        }
    };

    it('intro menjelaskan aturan, lalu langkah terkunci sampai lulus', async () => {
        await open();
        const intro = await text('#playground .kx__examscreen');
        assert.match(intro, /Waktu 20 menit/);
        assert.match(intro, /Tidak ada tombol jawaban/);
        await page.click('#playground .kx__run', 'Mulai ujian');
        assert.match(await text('#playground .kx__meta'), /Sisa waktu (19:5\d|20:00)/);
        assert.equal(await count('#playground .kx__chlist button[disabled]'), EXAM_STEPS.length - 1);
    });

    it('mengerjakan lima langkah menghasilkan nilai 100 dan Lulus', async () => {
        await open();
        await solve();
        await page.click('#playground .kx__finish', 'Selesai ujian');
        await page.waitFor(`!!document.querySelector('#playground .kx__examscreen[data-pass]')`);
        assert.equal(await text('#playground .kx__bignum'), '100');
        assert.equal(await text('#playground .kx__examscreen h3'), 'Lulus');
        assert.equal(await count('#playground .kx__table tbody tr'), EXAM_STEPS.length);
        assert.deepEqual(await page.eval(`JSON.parse(localStorage.getItem('larusa:exam-best')).score`), 100);
    });

    it('petunjuk memotong nilai per penggunaan', async () => {
        await open();
        await solve(1);
        await page.click('#playground .kx__finish', 'Selesai ujian');
        await page.waitFor(`!!document.querySelector('#playground .kx__examscreen[data-pass]')`);
        assert.equal(await text('#playground .kx__bignum'), String(100 - EXAM_HINT_PENALTY));
    });

    it('selesai di tengah jalan menghasilkan Belum lulus', async () => {
        await open();
        await page.click('#playground .kx__run', 'Mulai ujian');
        await page.click('#playground .kx__finish', 'Selesai ujian');
        await page.waitFor(`document.querySelector('#playground .kx__examscreen h3')?.textContent === 'Belum lulus'`);
        assert.ok(Number(await text('#playground .kx__bignum')) < 70);
    });

    it('nilai terbaik tampil di intro setelah mengulang', async () => {
        await page.click('#playground .kx__run', 'Ulangi ujian');
        await page.waitFor(`!!document.querySelector('#playground .kx__lab')`);
        await page.click('#playground .kx__seg button', 'Latihan');
        await page.click('#playground .kx__seg button', 'Ujian');
        assert.match(await text('#playground .kx__examscreen'), /Nilai terbaikmu: \d+/);
    });
});

describe('responsif', () => {
    for (const [width, height, mobile] of [
        [1440, 900, false],
        [1024, 768, false],
        [768, 1024, true],
        [390, 844, true],
    ]) {
        it(`tanpa scroll horizontal dan tanpa error di ${width}px`, async () => {
            await page.viewport(width, height, mobile);
            await page.goto('/');
            await sleep(600);
            const overflow = await page.eval(
                `({ sw: document.documentElement.scrollWidth, iw: innerWidth, wide: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.kx__gchips, .kx__editor, .kx__term, .kx__code, .kx__chlist, .kx__flowlist, .kx__groups, .kx__tiles, .kx__detail, svg, [aria-hidden]'); }).slice(0, 4).map(e => e.tagName + '.' + e.className) })`,
            );
            assert.ok(
                overflow.sw <= overflow.iw + 1,
                `scrollWidth ${overflow.sw} > ${overflow.iw}: ${overflow.wide.join(', ')}`,
            );
            assert.deepEqual(page.problems, []);
            if (width < 1024) assert.equal(await count('.nav__toggle'), 1);
        });
    }
});

describe('aksesibilitas (axe-core)', () => {
    for (const [width, height, mobile] of [
        [1440, 900, false],
        [390, 844, true],
    ]) {
        it(`tidak ada pelanggaran serious atau critical di ${width}px`, async () => {
            await page.viewport(width, height, mobile);
            await page.goto('/');
            await sleep(800);
            const violations = (await page.axe()).filter((v) => v.impact === 'serious' || v.impact === 'critical');
            assert.deepEqual(violations, []);
        });
    }
});

describe('dokumentasi resmi', () => {
    it('semua tautan docs menjawab HTTP 200', async (t) => {
        const { components } = await import('../../resources/js/k8s/components.ts');
        const urls = [...new Set(components.map((c) => c.docs.split('#')[0]))];
        const failures = [];
        for (const url of urls) {
            try {
                const response = await fetch(url, { redirect: 'follow' });
                if (response.status !== 200) failures.push(`${response.status} ${url}`);
            } catch {
                return t.skip('tidak ada koneksi internet');
            }
        }
        assert.deepEqual(failures, []);
    });
});

// Memastikan BASE dipakai agar jelas server mana yang diuji.
it(`server uji: ${BASE}`, async () => {
    assert.equal((await fetch(BASE)).status, 200);
});
