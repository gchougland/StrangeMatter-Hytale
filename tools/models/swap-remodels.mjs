// Copies the remodelled machines from docs/models/<Name>/ into the asset pack and points their items at the new
// textures. Run each machine's build script first (it writes docs/models/<Name>/).
//
//   node tools/models/swap-remodels.mjs           copy and patch
//   node tools/models/swap-remodels.mjs --dry     only print what it would do
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, writePng } from './kit/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RES = path.join(ROOT, 'src/main/resources');
const DRY = process.argv.includes('--dry');
const B = 'Blocks/StrangeMatter';
const A = `${B}/Automation`;

// item, docs folder, models [docs file -> pack path], textures [docs file -> pack path], and what the item's
// texture references become ({ old: new }). Working textures that have no repaint use the idle one.
const MACHINES = [
  { item: 'Resonance_Condenser', dir: 'ResonanceCondenser', models: { 'resonance_condenser.blockymodel': `${B}/resonance_condenser.blockymodel` }, textures: { 'resonance_condenser_painted.png': `${B}/resonance_condenser.png` } },
  { item: 'Research_Machine', dir: 'ResearchMachine', models: { 'research_machine.blockymodel': `${B}/research_machine.blockymodel` }, textures: { 'research_machine_painted.png': `${B}/research_machine.png` } },
  { item: 'Anomaly_Nullifier', dir: 'AnomalyNullifier', models: { 'anomaly_nullifier.blockymodel': `${B}/anomaly_nullifier.blockymodel` }, textures: { 'anomaly_nullifier_painted.png': `${B}/anomaly_nullifier.png`, 'anomaly_nullifier_working_painted.png': `${B}/anomaly_nullifier_working.png` } },
  { item: 'Rift_Stabilizer', dir: 'RiftStabilizer', models: { 'rift_stabilizer.blockymodel': `${B}/rift_stabilizer.blockymodel` }, textures: { 'rift_stabilizer_painted.png': `${B}/rift_stabilizer.png` } },
  { item: 'Stasis_Projector', dir: 'StasisProjector', models: { 'stasis_projector.blockymodel': `${B}/stasis_projector.blockymodel` }, textures: { 'stasis_projector_painted.png': `${B}/stasis_projector.png` } },
  { item: 'Reality_Forge', dir: 'RealityForge', models: { 'reality_forge.blockymodel': `${B}/reality_forge.blockymodel` }, textures: { 'reality_forge_painted.png': `${B}/reality_forge.png`, 'reality_forge_working_painted.png': `${B}/reality_forge_working.png` } },
  { item: 'Paradoxical_Energy_Cell', dir: 'ParadoxicalEnergyCell', models: { 'paradoxical_energy_cell.blockymodel': `${B}/paradoxical_energy_cell.blockymodel` }, textures: { 'paradoxical_energy_cell_painted.png': `${B}/paradoxical_energy_cell.png` } },
  { item: 'Resonant_Energy_Storage', dir: 'ResonantEnergyStorage', models: { 'resonant_energy_storage.blockymodel': `${B}/resonant_energy_storage.blockymodel` }, textures: { 'resonant_energy_storage_painted.png': `${B}/resonant_energy_storage.png` } },
  { item: 'Resonant_Burner', dir: 'ResonantBurner', models: { 'resonant_burner.blockymodel': `${B}/resonant_burner.blockymodel`, 'resonant_burner_gadget_dock.blockymodel': `${B}/resonant_burner_gadget_dock.blockymodel` }, textures: { 'resonant_burner_painted.png': `${B}/resonant_burner.png`, 'resonant_burner_gadget_dock_painted.png': `${B}/resonant_burner_gadget_dock.png` } },
  { item: 'Resonant_Charging_Station', dir: 'ResonantChargingStation', models: { 'resonant_charging_station.blockymodel': `${B}/resonant_charging_station.blockymodel` }, textures: { 'resonant_charging_station_painted.png': `${B}/resonant_charging_station.png` } },
  { item: 'Levitation_Pad', dir: 'LevitationPad', models: { 'levitation_pad.blockymodel': `${B}/levitation_pad.blockymodel` }, textures: { 'levitation_pad_painted.png': `${B}/levitation_pad.png` } },
  { item: 'Laboratory_Bench', dir: 'LaboratoryBench', models: { 'laboratory_bench.blockymodel': `${B}/laboratory_bench.blockymodel` }, textures: { 'laboratory_bench_painted.png': `${B}/laboratory_bench.png` } },
  // The automation machines shared automation.png (and automation_working.png) with the gravitic tubes. They get
  // textures of their own; the tubes keep the shared ones.
  { item: 'Flux_Furnace', dir: 'FluxFurnace', models: { 'flux_furnace.blockymodel': `${A}/flux_furnace.blockymodel`, 'flux_furnace_tier2.blockymodel': `${A}/flux_furnace_tier2.blockymodel` }, textures: { 'flux_furnace_painted.png': `${A}/flux_furnace.png` }, retarget: { [`${A}/automation.png`]: `${A}/flux_furnace.png`, [`${A}/automation_working.png`]: `${A}/flux_furnace.png` } },
  { item: 'Resonant_Separator', dir: 'ResonantSeparator', models: { 'resonant_separator.blockymodel': `${A}/resonant_separator.blockymodel` }, textures: { 'resonant_separator_painted.png': `${A}/resonant_separator.png` }, retarget: { [`${A}/automation.png`]: `${A}/resonant_separator.png`, [`${A}/automation_working.png`]: `${A}/resonant_separator.png` } },
  { item: 'Pattern_Assembler', dir: 'PatternAssembler', models: { 'pattern_assembler.blockymodel': `${A}/pattern_assembler.blockymodel`, 'pattern_assembler_tier2.blockymodel': `${A}/pattern_assembler_tier2.blockymodel`, 'pattern_assembler_tier3.blockymodel': `${A}/pattern_assembler_tier3.blockymodel` }, textures: { 'pattern_assembler_painted.png': `${A}/pattern_assembler.png` }, retarget: { [`${A}/automation.png`]: `${A}/pattern_assembler.png`, [`${A}/automation_working.png`]: `${A}/pattern_assembler.png` } },
];

const hasSoftAlpha = (file) => {
  const { rgba } = decodePng(fs.readFileSync(file));
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 0 && rgba[i] < 255) return true;
  return false;
};

for (const m of MACHINES) {
  const src = path.join(ROOT, 'docs/models', m.dir);
  const log = [];
  let soft = false;
  for (const [from, to] of Object.entries({ ...m.models, ...m.textures })) {
    const a = path.join(src, from);
    if (!fs.existsSync(a)) throw new Error(`${m.item}: missing ${path.relative(ROOT, a)}`);
    if (from.endsWith('.png') && hasSoftAlpha(a)) soft = true;
    log.push(`${from} -> ${to}`);
    if (DRY) continue;
    const dest = path.join(RES, 'Common', to);
    if (!from.endsWith('.png')) { fs.copyFileSync(a, dest); continue; }
    // The mod's atlas policy (tools/validate_model_atlases.py): sides are powers of two. Clear space is added on
    // the right and at the bottom, so every UV keeps its texel.
    const im = decodePng(fs.readFileSync(a));
    const pow2 = (v) => 2 ** Math.ceil(Math.log2(Math.max(32, v)));
    const W = pow2(im.width), H = pow2(im.height);
    if (W === im.width && H === im.height) { fs.copyFileSync(a, dest); continue; }
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < im.height; y++) out.set(im.rgba.subarray(y * im.width * 4, (y + 1) * im.width * 4), y * W * 4);
    writePng(dest, W, H, out);
    log.push(`padded ${im.width}x${im.height} to ${W}x${H}`);
  }
  const itemFile = path.join(RES, 'Server/Item/Items/StrangeMatter', `SM_${m.item}.json`);
  let text = fs.readFileSync(itemFile, 'utf8');
  for (const [from, to] of Object.entries(m.retarget || {})) text = text.split(`"${from}"`).join(`"${to}"`);
  // See-through paint is cut unless the block asks for blending. Patched as text, after the Opacity line, so the
  // rest of the file keeps its own formatting.
  if (soft && !JSON.parse(text).BlockType.RequiresAlphaBlending) {
    const re = /^([ \t]*)"Opacity": "[^"]*",?\r?\n/m;
    const hit = text.match(re);
    if (!hit) throw new Error(`${m.item}: no Opacity line to put RequiresAlphaBlending after`);
    const line = hit[0].endsWith(',\n') || hit[0].endsWith(',\r\n') ? hit[0] : hit[0].replace(/(\r?\n)$/, ',$1');
    text = text.replace(re, `${line}${hit[1]}"RequiresAlphaBlending": true${hit[0].trimEnd().endsWith(',') ? ',' : ''}\n`);
    log.push('RequiresAlphaBlending: true');
  }
  JSON.parse(text); // still valid
  if (!DRY && text !== fs.readFileSync(itemFile, 'utf8')) fs.writeFileSync(itemFile, text);
  console.log(`${m.item}: ${log.join('; ')}`);
}
console.log(DRY ? '\nDry run: nothing written.' : '\nSwapped. Next: asset_validate, gradle check, renders.');
