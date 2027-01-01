// Ready-made decks, all from Premiere, so there's something to play with at once.
// Each entry is "card" or "card*copies"; ids are the Premiere Limited ones.
import { SECTIONS } from './catalog.js';

const DILEMMAS = 'alien-parasites archer armus-skin-of-evil nausicaans chalnoth microvirus sarjenka matriarchal-society anaphasic-organism radioactive-garbage-scow cosmic-string-fragment microbiotic-colony gravitic-mine nitrium-metal-parasites menthar-booby-trap barclay-s-protomorphosis-disease two-dimensional-creatures null-space';
const SUPPORT = 'kevin-uxbridge*2 amanda-rogers long-range-scan full-planet-scan emergency-transporter-armbands escape-pod near-warp-transport palor-toff-alien-trader subspace-schism wormhole*2 the-traveler-transcendence*2 red-alert metaphasic-shields where-no-one-has-gone-before tricorder medical-kit';

const LISTS = {
  'starter-federation': {
    name: 'Federation Starter',
    missions: 'diplomacy-mission excavation restore-errant-moon test-mission repair-mission investigate-disappearance',
    seed: `federation-outpost ${DILEMMAS} betazoid-gift-box vulcan-stone-of-gol`,
    draw: `jean-luc-picard william-t-riker data geordi-la-forge beverly-crusher worf deanna-troi wesley-crusher tasha-yar leah-brahms reginald-barclay shelby thomas-riker neela-daren richard-galen alyssa-ogawa taurik taitt jenna-d-sora mendon hannah-bates linda-larson*2 mcknight satelk sarek
      u-s-s-enterprise u-s-s-nebula u-s-s-excelsior u-s-s-oberth*2 u-s-s-miranda runabout engineering-kit starfleet-type-ii-phaser incoming-message-federation ${SUPPORT}`,
  },
  'starter-klingon': {
    name: 'Klingon Starter',
    missions: 'krios-suppression cloaked-mission relief-mission wormhole-negotiations explore-typhon-expanse explore-black-cluster',
    seed: `klingon-outpost ${DILEMMAS} horga-hn kurlan-naiskos`,
    draw: `gowron kurn k-mpec kahless duras lursa b-etor kargan klag k-vada koroth kurak torin torak nu-daq morag korris konmel batrell divok vekma kromm gorath kle-eg b-ijik vagh k-tesh
      i-k-c-bortas i-k-c-vor-cha i-k-c-hegh-ta i-k-c-buruk i-k-c-k-vort*2 i-k-c-pagh klingon-disruptor*2 incoming-message-klingon klingon-death-yell klingon-right-of-vengeance ${SUPPORT}`,
  },
  'starter-romulan': {
    name: 'Romulan Starter',
    missions: 'covert-installation covert-rescue strategic-diversion expose-covert-supply study-lonka-pulsar secret-salvage',
    seed: `romulan-outpost ${DILEMMAS} tox-uthat varon-t-disruptor`,
    draw: `tomalak sela toreth mendak alidar-jarok tebok movar galathon neral pardek taibak n-vek mirok palteth tarus tallus thei taul takket varel parem selok bochra tokath jaron tomek jera
      d-deridex devoras khazara haakona science-vessel*2 scout-vessel pi romulan-disruptor*2 incoming-message-romulan ${SUPPORT}`,
  },
};

const read = (words = '') => Object.fromEntries(words.trim().split(/\s+/).filter(Boolean).map((w) => { const [id, n] = w.split('*'); return [`${id}-pl`, Number(n || 1)]; }));

export const STARTERS = Object.entries(LISTS).map(([id, { name, ...lists }]) => ({
  id, name, starter: true, cards: Object.fromEntries(SECTIONS.map((s) => [s, read(lists[s])])),
}));
