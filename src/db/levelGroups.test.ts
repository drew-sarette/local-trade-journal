import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedIdFor } from '../domain/ids';
import { DEFAULT_LEVEL_GROUPS } from '../domain/levelGroups';
import { createLevel, createLevelGroup, deleteLevelGroup, recolorLevel, recolorLevelGroup, renameLevelGroup, setLevelGroup } from './levelGroups';
import { createNamed } from './lists';
import { JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

const color = async (id: string) => (await db.levelNames.get(id))?.color;
const prior = seedIdFor('levelGroups', 'Prior day');
const pdh = seedIdFor('levelNames', 'pdH');

describe('level groups', () => {
  it('a new database has the starter groups and levels', async () => {
    expect(await db.levelGroups.count()).toBe(DEFAULT_LEVEL_GROUPS.length);
    expect(await db.levelNames.get(pdh)).toMatchObject({ groupId: prior, color: '#64748b' });
  });

  it('recoloring a group recolors its levels; a level can then have its own color', async () => {
    await recolorLevelGroup(db, prior, '#010203');
    expect(await color(pdh)).toBe('#010203');
    expect(await color(seedIdFor('levelNames', 'pdL'))).toBe('#010203');
    expect(await color(seedIdFor('levelNames', 'IBH'))).not.toBe('#010203');
    await recolorLevel(db, pdh, '#ffffff');
    expect(await color(pdh)).toBe('#ffffff');
  });

  it('a level moved into a group takes its color; moved out, it keeps it', async () => {
    const id = await createNamed(db, 'levelNames', 'Round number');
    const group = await createLevelGroup(db, 'Psych');
    await recolorLevelGroup(db, group, '#123456');
    await setLevelGroup(db, id, group);
    expect(await db.levelNames.get(id)).toMatchObject({ groupId: group, color: '#123456' });
    await setLevelGroup(db, id, null);
    expect(await db.levelNames.get(id)).toMatchObject({ groupId: null, color: '#123456' });
  });

  it('a level added in a group gets its color', async () => {
    const id = await createLevel(db, 'PWH', prior);
    expect(await db.levelNames.get(id)).toMatchObject({ groupId: prior, color: '#64748b' });
  });

  it('level names are unique across groups: adding one that exists elsewhere is refused, not moved', async () => {
    const rth = seedIdFor('levelGroups', 'RTH VWAP');
    await expect(createLevel(db, 'gvwap', rth)).rejects.toThrow('"gVWAP" already exists in Globex VWAP');
    expect((await db.levelNames.get(seedIdFor('levelNames', 'gVWAP')))?.groupId).toBe(seedIdFor('levelGroups', 'Globex VWAP'));
    await expect(createLevel(db, 'PDH', null)).rejects.toThrow('already exists in Prior day');
    // Already in this group: that level is returned (and unarchived).
    await db.levelNames.update(pdh, { archived: true });
    expect(await createLevel(db, 'pdh', prior)).toBe(pdh);
    expect((await db.levelNames.get(pdh))?.archived).toBe(false);
  });

  it('group names are unique (any case), and deleting a group keeps its levels', async () => {
    await expect(createLevelGroup(db, 'prior DAY')).rejects.toThrow('already exists');
    await expect(renameLevelGroup(db, seedIdFor('levelGroups', 'Overnight'), 'Prior day')).rejects.toThrow('already exists');
    await deleteLevelGroup(db, prior);
    expect(await db.levelNames.get(pdh)).toMatchObject({ groupId: null, deleted: false, color: '#64748b' });
    expect((await db.levelGroups.get(prior))?.deleted).toBe(true);
  });
});
