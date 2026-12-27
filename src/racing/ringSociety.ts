import {
  AiPersonalityProfile,
  CompetitiveRaceDefinition,
  RiderCharacterId,
} from './raceTypes';

export type ClubRankId = 'outsider' | 'prospect' | 'contender' | 'rival' | 'champion';

export interface ClubRankInfo {
  id: ClubRankId;
  title: string;
  nextTitle: string | null;
  racesToNext: number;
}

export const RING_SOCIETY_RIDERS: Record<RiderCharacterId, AiPersonalityProfile> = {
  aarav: {
    id: 'aarav',
    name: 'Aarav (CSE)',
    roleTitle: 'Former Campus Champion',
    accentColor: '#2563eb',
    cornerAggression: 1.04,
    accelFocus: 1.01,
    lineDiscipline: 0.85,
    consistency: 0.84,
  },
  riya: {
    id: 'riya',
    name: 'Riya (ECE)',
    roleTitle: 'Precision Rider',
    accentColor: '#16a34a',
    cornerAggression: 0.99,
    accelFocus: 0.98,
    lineDiscipline: 0.96,
    consistency: 0.95,
  },
  vikram: {
    id: 'vikram',
    name: 'Vikram (ME)',
    roleTitle: 'Highway Rival',
    accentColor: '#f59e0b',
    cornerAggression: 0.97,
    accelFocus: 1.05,
    lineDiscipline: 0.78,
    consistency: 0.76,
  },
  kabir: {
    id: 'kabir',
    name: 'Kabir (Final Yr)',
    roleTitle: 'Outer-Road Specialist',
    accentColor: '#9333ea',
    cornerAggression: 1.05,
    accelFocus: 1.04,
    lineDiscipline: 0.94,
    consistency: 0.92,
  },
};

export function computeClubRank(completedRaceIds: ReadonlyArray<string>, totalWins: number): ClubRankInfo {
  const uniqueCompleted = completedRaceIds.length;
  if (completedRaceIds.includes('race_odyssey_gp') && totalWins >= 2) {
    return { id: 'champion', title: 'Odyssey Champion', nextTitle: null, racesToNext: 0 };
  }
  if (uniqueCompleted >= 3 || (uniqueCompleted >= 2 && totalWins >= 1)) {
    return { id: 'rival', title: 'Society Rival', nextTitle: 'Odyssey Champion', racesToNext: 1 };
  }
  if (uniqueCompleted >= 2) {
    return { id: 'contender', title: 'Highway Contender', nextTitle: 'Society Rival', racesToNext: 1 };
  }
  if (uniqueCompleted >= 1) {
    return { id: 'prospect', title: 'Ring Prospect', nextTitle: 'Highway Contender', racesToNext: 1 };
  }
  return { id: 'outsider', title: 'Campus Rider', nextTitle: 'Ring Prospect', racesToNext: 1 };
}

export function evaluateRaceUnlock(
  race: CompetitiveRaceDefinition,
  completedRaceIds: ReadonlyArray<string>
): { unlocked: boolean; reason: string } {
  const req = race.unlockRequirement;
  if (req.type === 'always') {
    return { unlocked: true, reason: req.label };
  }
  if (req.type === 'races_completed') {
    const need = req.minCompleted ?? 1;
    const ok = completedRaceIds.length >= need;
    return { unlocked: ok, reason: ok ? 'Unlocked' : req.label };
  }
  if (req.type === 'races_list') {
    const required = req.requiredRaceIds ?? [];
    const missing = required.filter((id) => !completedRaceIds.includes(id));
    return {
      unlocked: missing.length === 0,
      reason: missing.length === 0 ? 'Unlocked' : req.label,
    };
  }
  return { unlocked: true, reason: 'Open' };
}

export interface ClubDialogueContext {
  completedRaceIds: ReadonlyArray<string>;
  totalWins: number;
  lastRaceId: string | null;
  lastRaceWon: boolean | null;
}

export function getClubMemberDialogue(
  riderId: RiderCharacterId,
  ctx: ClubDialogueContext
): { greeting: string; hint: string } {
  const count = ctx.completedRaceIds.length;
  const wonLast = ctx.lastRaceWon;

  switch (riderId) {
    case 'aarav':
      if (count === 0) {
        return {
          greeting:
            "New bike? We run The Ring Society outside the gate. Keep it tidy on the campus corners first, then let's see if you stay in my mirrors.",
          hint: 'Start Campus Championship or The Gate Run from the Gate Hub outside.',
        };
      }
      if (wonLast === false) {
        return {
          greeting:
            'You carried too much speed into the apex and ran wide. Brake a beat earlier, lean through, and get on the throttle on exit.',
          hint: 'Use Space briefly before tight 90-degree campus corners.',
        };
      }
      if (ctx.completedRaceIds.includes('race_odyssey_gp')) {
        return {
          greeting:
            "Alright, I'll admit it—taking the Odyssey loop cleanly through the gate takes real nerve. You earned the top spot.",
          hint: 'Hard mode pushes AI corner commitment if you want a rematch.',
        };
      }
      return {
        greeting:
          "Not bad out there! The Gate Run is one thing, wait till Kabir sets the pace out on the North Ridge.",
        hint: 'Highway Sprint starts west by Kisan Dhaba.',
      };

    case 'riya':
      if (count === 0) {
        return {
          greeting:
            "Hey! Don't listen to Aarav's ego—smooth lines beat reckless throttle every single lap, especially near Chhoti Nadi Bridge.",
          hint: 'Look for the glowing checkpoint gates and follow the racing line.',
        };
      }
      if (wonLast === false) {
        return {
          greeting:
            "Tough finish, right? Try tucking into a slipstream behind Vikram on the state highway before braking for the bend.",
          hint: 'Drafting 4 to 14m behind a rider gives a slight slipstream speed boost.',
        };
      }
      return {
        greeting:
          'Clean braking zones today. Keep that rhythm for the Midnight Odyssey—visibility drops fast past the paddy fields.',
        hint: 'Head to North Ridge Chowk or the Gate Hub to enter Midnight Odyssey.',
      };

    case 'vikram':
      if (count === 0) {
        return {
          greeting:
            "Another freshman thinking they're quick on a 150? Meet us on the straight past the dhaba—my bike pulls harder than anyone's here.",
          hint: 'Complete one race to unlock Highway Sprint at Kisan Dhaba.',
        };
      }
      if (wonLast === false) {
        return {
          greeting:
            "Haha, told you! Once we hit the Barbigha straight there's no catching me unless you stay glued to my rear wheel.",
          hint: 'Keep steady throttle on asphalt—grass and mud shoulders slow your bike down.',
        };
      }
      return {
        greeting:
          "Okay, okay, you actually got past me on the straight! Next time I'm not lifting off before the bridge.",
        hint: 'Check the full map [M] to set a waypoint to any racing hub.',
      };

    case 'kabir':
      if (count === 0) {
        return {
          greeting:
            "I'm Kabir. Most students never ride past the main gate. Put in a few laps with Aarav and Riya first, then meet me on the outside road.",
          hint: 'The Gate Racing Hub sits just outside the Main Entrance Gate.',
        };
      }
      if (!ctx.completedRaceIds.includes('race_midnight_odyssey')) {
        return {
          greeting:
            "Good pace on the daytime circuits. When you're ready for dark roads and headlight beams, the Midnight Odyssey starts at North Ridge Chowk.",
          hint: 'Finish The Gate Run or Highway Sprint to unlock Midnight Odyssey.',
        };
      }
      if (!ctx.completedRaceIds.includes('race_odyssey_gp')) {
        return {
          greeting:
            "You've handled the bridge, the highway, and the night loop. Odyssey Grand Prix is open—gate to countryside and back home.",
          hint: 'Enter Odyssey Grand Prix from the Gate Hub or Journal [J].',
        };
      }
      return {
        greeting:
          'From campus newcomer to Odyssey Champion. Keep the roads respectful, and see you on the grid whenever you want another run.',
        hint: 'All 5 Ring Society races are open to replay at any difficulty.',
      };
  }
}
