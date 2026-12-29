// Сè што зборува со базата е тука. Без Firebase вредности се користи пробна меморија.
import { firebaseConfig } from './firebase-config.js';
export const demo = !firebaseConfig.apiKey;
export const newId = () => [...crypto.getRandomValues(new Uint8Array(15))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);

async function live() {
  const F = await import('./firebase.js');
  const app = F.initializeApp(firebaseConfig);
  const auth = F.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const house = h => F.doc(db, 'households', h);
  const col = (h, c) => F.collection(db, 'households', h, c);
  const rows = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
  const key = uid => 'smhb-house-' + uid;
  const remember = (uid, h) => { try { h ? localStorage.setItem(key(uid), h) : localStorage.removeItem(key(uid)); } catch {} };
  return {
    onAuth: cb => F.onAuthStateChanged(auth, u => cb(u && { uid: u.uid, name: (u.displayName || u.email || '').split(' ')[0] })),
    signIn: () => F.signInWithPopup(auth, new F.GoogleAuthProvider()),
    signOut: () => F.signOut(auth),
    async findHouse(uid) {
      try { const h = localStorage.getItem(key(uid)); if (h) return h; } catch {}
      const s = await F.getDoc(F.doc(db, 'users', uid));
      const h = s.exists() ? s.data().house : null;
      if (h) remember(uid, h);
      return h;
    },
    forget: uid => remember(uid, null),
    async create(u, budget) {
      const h = newId();
      await F.setDoc(house(h), { members: [u.uid], names: { [u.uid]: u.name }, income: budget.income || 0 });
      const b = F.writeBatch(db);
      budget.categories.forEach((c, i) => b.set(F.doc(col(h, 'categories'), newId()), { ...c, order: i }));
      b.set(F.doc(db, 'users', u.uid), { house: h });
      await b.commit();
      remember(u.uid, h);
      return h;
    },
    async join(u, h) {
      await F.updateDoc(house(h), { members: F.arrayUnion(u.uid), ['names.' + u.uid]: u.name });
      await F.setDoc(F.doc(db, 'users', u.uid), { house: h });
      remember(u.uid, h);
      return h;
    },
    subHouse: (h, cb, err) => F.onSnapshot(house(h), s => cb(s.data()), err),
    subCats: (h, cb, err) => F.onSnapshot(col(h, 'categories'), s => cb(rows(s)), err),
    subMonth: (h, m, cb, err) => F.onSnapshot(F.query(col(h, 'entries'), F.where('month', '==', m)), s => cb(rows(s)), err),
    subYear: (h, y, cb, err) => F.onSnapshot(F.query(col(h, 'entries'), F.where('month', '>=', y + '-01'), F.where('month', '<=', y + '-12')), s => cb(rows(s)), err),
    subSince: (h, d, cb, err) => F.onSnapshot(F.query(col(h, 'entries'), F.where('date', '>=', d)), s => cb(rows(s)), err),
    subPots: (h, cb, err) => F.onSnapshot(F.query(col(h, 'entries'), F.where('pot', '==', true)), s => cb(rows(s)), err),
    // Не се чека одговор: без сигнал записот останува на телефонот и се праќа подоцна.
    saveHouse: (h, data) => F.updateDoc(house(h), data),
    save: (h, c, id, data) => F.setDoc(F.doc(col(h, c), id), data),
    remove: (h, c, id) => F.deleteDoc(F.doc(col(h, c), id))
  };
}

function memory() {
  const d = { house: null, categories: new Map(), entries: new Map() };
  const subs = new Set();
  const fire = () => subs.forEach(f => f());
  const sub = f => { subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  const all = c => [...d[c]].map(([id, v]) => ({ ...v, id }));
  return {
    onAuth: cb => queueMicrotask(() => cb({ uid: 'me', name: 'Јас' })),
    signIn: async () => {}, signOut: async () => location.reload(),
    findHouse: async () => null, forget() {},
    async create(u, b) {
      d.house = { members: ['me'], names: { me: u.name }, income: b.income || 0 };
      b.categories.forEach((c, i) => d.categories.set('c' + i, { ...c, order: i }));
      return 'demo';
    },
    async join() { throw new Error('demo'); },
    subHouse: (h, cb) => sub(() => cb(d.house)),
    subCats: (h, cb) => sub(() => cb(all('categories'))),
    subMonth: (h, m, cb) => sub(() => cb(all('entries').filter(e => e.month === m))),
    subYear: (h, y, cb) => sub(() => cb(all('entries').filter(e => e.month.startsWith(y)))),
    subSince: (h, x, cb) => sub(() => cb(all('entries').filter(e => e.date >= x))),
    subPots: (h, cb) => sub(() => cb(all('entries').filter(e => e.pot))),
    async saveHouse(h, x) { Object.assign(d.house, x); fire(); },
    async save(h, c, id, x) { d[c].set(id, x); fire(); },
    async remove(h, c, id) { d[c].delete(id); fire(); }
  };
}
export const store = demo ? memory() : await live();
