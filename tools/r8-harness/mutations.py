"""Deliberate production-behaviour changes used to prove the harness can see them.

Each mutation is applied to an ISOLATED COPY of the working tree (never to the repository), run
against the baseline traces, and discarded. `old` must occur exactly once in `file`; if a later
refactor moves the code, update the pattern (the `mutate` command reports a pattern that no longer
matches instead of silently passing).

`scenarios` lists where the change should be visible. A mutation that is NOT detected is a finding
about the harness, not a pass: it is reported as such.
"""

MUTATIONS = [
    {
        'id': 'ai-after-simulation',
        'description': 'frame order: the enemy AI acts after the simulation step instead of before it',
        'file': 'web/src/GameApplication.ts',
        'old': "            runEnemyAIUpdate(delta);\n            advanceBattleSimulation(delta, time);\n",
        'new': "            advanceBattleSimulation(delta, time);\n            runEnemyAIUpdate(delta);\n",
        'scenarios': ['s1-idle-ai', 's2-build-train-sell'],
    },
    {
        'id': 'drop-nexus-haptic',
        'description': 'feedback: the "Nexus under attack" vibration is removed',
        'file': 'web/src/GameApplication.ts',
        'old': "                    showToast('¡NEXUS BAJO ATAQUE!');\n                    haptics.nexusUnderAttack();\n",
        'new': "                    showToast('¡NEXUS BAJO ATAQUE!');\n",
        'scenarios': ['s5-match-end'],
    },
    {
        'id': 'nuclear-shake',
        'description': 'feedback: the camera shake of a Nexus explosion drops from 4.5 to 0.5',
        'file': 'web/src/GameApplication.ts',
        'old': "            cameraShake = 4.5;\n",
        'new': "            cameraShake = 0.5;\n",
        'scenarios': ['s5-match-end'],
    },
    {
        'id': 'build-sound-pitch',
        'description': 'audio: the build chime rises to 1760 Hz instead of 880 Hz',
        'file': 'web/src/platform/SoundEffects.ts',
        'old': "osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15);",
        'new': "osc.frequency.exponentialRampToValueAtTime(1760, this.ctx.currentTime + 0.15);",
        'scenarios': ['s2-build-train-sell'],
    },
    {
        'id': 'shield-sync-before-strikes',
        'description': 'frame order (subtle): shield visuals sync before the reward strikes advance',
        'file': 'web/src/GameApplication.ts',
        'old': "            advanceRewardStrikes(delta);\n            battlefieldView.syncShields(currentShieldState(), gameplayClockMs);\n",
        'new': "            battlefieldView.syncShields(currentShieldState(), gameplayClockMs);\n            advanceRewardStrikes(delta);\n",
        'scenarios': ['s3-rewards', 's4-shield'],
    },
]
