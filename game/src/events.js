// Random events: what can happen when the fleet arrives at a system, and the choices each
// one offers. An event is data: title, flavour text, and 2-3 choices. Each choice is a label
// plus an effect function that mutates the fleet state and returns log lines. Effects live
// here so the fleet module stays about movement and resources.
import { pick } from './random.js';

function clampFuel(state, amount) {
  state.fuel = Math.max(0, Math.min(state.fuelMax, state.fuel + amount));
}
function clampSupplies(state, amount) {
  state.supplies = Math.max(0, Math.min(state.suppliesMax, state.supplies + amount));
}

export const EVENT_KINDS = {
  flare: {
    title: 'SOLAR FLARE',
    text: 'The star is throwing off a violent flare. Radiation is spiking across the fleet.',
    choices: [
      {
        label: 'Raise shields (fuel -4)',
        effect(state) {
          clampFuel(state, -4);
          return ['Shields held. The flare washes over the hull, harmless.'];
        },
      },
      {
        label: 'Ride it out (supplies -5)',
        effect(state) {
          clampSupplies(state, -5);
          return ['The flare scorches the outer decks. Rations and spares are lost to fires.'];
        },
      },
    ],
  },
  distress: {
    title: 'DISTRESS CALL',
    text: 'A stranded freighter is drifting with a dead reactor. Its crew of nine is asking for help.',
    choices: [
      {
        label: 'Rescue the crew (fuel -5)',
        effect(state) {
          clampFuel(state, -5);
          state.credits += 25;
          state.reputation += 2;
          return [
            'The crew is brought aboard, shaken but alive.',
            'Their captain hands over a salvage cache: +25 credits. Word spreads: reputation +2.',
          ];
        },
      },
      {
        label: 'Log it and move on',
        effect(state) {
          state.reputation -= 1;
          return ['The call fades behind you. The log notes the decision, and nothing else.'];
        },
      },
    ],
  },
  pirates: {
    title: 'PIRATE AMBUSH',
    text: 'Raider skiffs drop out of hiding behind a dead moon, weapons hot. "Toll or trouble, captain."',
    choices: [
      {
        label: 'Pay the toll (credits -15)',
        effect(state) {
          state.credits = Math.max(0, state.credits - 15);
          return ['The raiders take their cut and peel away, laughing on an open channel.'];
        },
      },
      {
        label: 'Fight them off (supplies -6)',
        effect(state) {
          clampSupplies(state, -6);
          state.reputation += 1;
          return [
            'The escorts drive the raiders off, but the fight costs spares and munitions.',
            'Word of the victory spreads: reputation +1.',
          ];
        },
      },
      {
        label: 'Burn fuel and flee (fuel -8)',
        effect(state) {
          clampFuel(state, -8);
          return ['Full burn. The fleet outruns the raiders, but the tanks are lighter for it.'];
        },
      },
    ],
  },
  traders: {
    title: 'FRIENDLY TRADERS',
    text: 'A merchant convoy is running a market in this system. Their holds are open to the fleet.',
    choices: [
      {
        label: 'Buy fuel (credits -15, fuel +22)',
        effect(state) {
          if (state.credits < 15) return ['Not enough credits. The merchants shrug and close their hatches.'];
          state.credits -= 15;
          clampFuel(state, 22);
          return ['Tanks topped up from the convoy. Fuel +22.'];
        },
      },
      {
        label: 'Buy supplies (credits -10, supplies +12)',
        effect(state) {
          if (state.credits < 10) return ['Not enough credits. The merchants shrug and close their hatches.'];
          state.credits -= 10;
          clampSupplies(state, 12);
          return ['Crates of rations and spares loaded aboard. Supplies +12.'];
        },
      },
      {
        label: 'Sell survey data (credits +18)',
        effect(state) {
          if (state.charted === 0) return ['No survey data to sell yet. The merchants lose interest.'];
          state.credits += 18;
          return ['The convoy buys your star charts. Credits +18.'];
        },
      },
    ],
  },
  wormhole: {
    title: 'UNSTABLE WORMHOLE',
    text: 'Sensors catch a wormhole mouth spinning open nearby. It could cut days off the route — or scatter the fleet.',
    choices: [
      {
        label: 'Take the shortcut',
        effect(state) {
          if (state.random() < 0.3) {
            clampSupplies(state, -8);
            return ['The transit is rough. Loose cargo smashes across the holds: supplies -8.'];
          }
          return ['The fleet drops out of the wormhole far ahead, intact. The shortcut worked.'];
        },
      },
      {
        label: 'Give it a wide berth',
        effect() {
          return ['The wormhole collapses behind the fleet, untested. Some gambles are not worth it.'];
        },
      },
    ],
  },
  anomaly: {
    title: 'STRANGE ANOMALY',
    text: 'A derelict probe is broadcasting a looped signal in no known code. Its core is still warm.',
    choices: [
      {
        label: 'Investigate the probe (credits +20)',
        effect(state) {
          state.credits += 20;
          return [
            'The probe\'s core holds a cache of pre-Collapse navigation data.',
            'Sold to the archive service: +20 credits.',
          ];
        },
      },
      {
        label: 'Leave it drifting',
        effect() {
          return ['The signal keeps looping as the fleet pulls away. Whatever it was saying stays unsaid.'];
        },
      },
    ],
  },
  gas: {
    title: 'GAS GIANT SCOOP',
    text: 'A gas giant here is rich in hydrogen. The fleet can skim its upper clouds for fuel.',
    choices: [
      {
        label: 'Scoop fuel (fuel +18)',
        effect(state) {
          clampFuel(state, 18);
          return ['The scoops dip into the cloud tops. Tanks fill with fresh hydrogen: fuel +18.'];
        },
      },
      {
        label: 'Skip it — too risky',
        effect() {
          return ['The giant\'s storms look worse up close. The fleet moves on.'];
        },
      },
    ],
  },
};

/** The three Lost Colony clue events, in order. Each fires once, at its clue system. */
export const CLUE_EVENTS = [
  {
    title: 'CLUE I — A BEACON LOG',
    text: 'A half-buried beacon at the system edge is still repeating a colony manifest. It lists a world called Haven — and a bearing.',
    choices: [
      {
        label: 'Download the manifest',
        effect(state) {
          state.clues += 1;
          return ['Clue 1 of 3 found: the colony ship Meridian Dawn set course for a pale green star.'];
        },
      },
    ],
  },
  {
    title: 'CLUE II — THE MERIDIAN DAWN',
    text: 'The wreck of the colony ship Meridian Dawn drifts here, hull scorched but its log intact.',
    choices: [
      {
        label: 'Recover the ship log',
        effect(state) {
          state.clues += 1;
          return ['Clue 2 of 3 found: the Dawn reached Haven, then went silent. Its last fix is marked on the chart.'];
        },
      },
    ],
  },
  {
    title: 'CLUE III — A SURVIVOR\'S SIGNAL',
    text: 'A weak signal, decades old, repeats a single phrase: "Haven endures. Come home."',
    choices: [
      {
        label: 'Triangulate the signal',
        effect(state) {
          state.clues += 1;
          return ['Clue 3 of 3 found: the signal points to the far corner of the galaxy. The Lost Colony is real.'];
        },
      },
    ],
  },
];

/** Roll the event waiting at a system when the fleet arrives there. */
export function rollArrivalEvent(random, system, state) {
  if (system.clue && state.clues < 3) {
    // The clue for this system is the one matching how many clues are already held.
    return { kind: 'clue', index: state.clues, def: CLUE_EVENTS[state.clues] };
  }
  if (system.planets.some((p) => p.gasGiant) && random() < 0.45) {
    return { kind: 'gas', def: EVENT_KINDS.gas };
  }
  if (random() < 0.55) {
    const kind = pick(random, ['flare', 'distress', 'pirates', 'traders', 'wormhole', 'anomaly']);
    return { kind, def: EVENT_KINDS[kind] };
  }
  return null;
}
