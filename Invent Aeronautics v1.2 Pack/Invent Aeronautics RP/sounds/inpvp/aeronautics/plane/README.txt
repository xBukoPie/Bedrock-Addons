Drop the custom plane .ogg files in THIS folder with these exact names
(they are already declared in sounds/sound_definitions.json):

  engine_start.ogg   one-shot, ~1-2s   prop sputter-up to idle
  engine_loop.ogg    SEAMLESS ~1-2s    neutral mid-RPM prop drone (script re-triggers it
                                       every 4-10 ticks and pitches 0.7->1.3 as throttle/RPM
                                       -- record flat, no baked rev-up)
  engine_stop.ogg    one-shot, ~1-2s   prop winding down
  takeoff.ogg        one-shot, ~1s     whoosh / gear-up thump
  touchdown.ogg      one-shot, <1s     tire chirp / thump
  stall.ogg          one-shot, <0.5s   cockpit warning beep (re-triggered as an alarm)
  wind.ogg           SEAMLESS ~1-2s    airstream rush (volume scales with speed)
  taxi.ogg           SEAMLESS ~1s      tires rolling on runway rattle
  brake.ogg          one-shot, <1s     skid / brake squeal
  mount.ogg          one-shot, <0.5s   seat/harness click

Format: OGG Vorbis, MONO (stereo files don't attenuate positionally in Bedrock),
44.1kHz. Loop clips need matched head/tail so back-to-back plays are seamless.

After the files land, flip the SFX map in
behavior_packs/ipvp_as_bp/scripts/ipvp_as/sounds.js from the vanilla placeholder
ids to the ipvp_as:plane.* events. Adding files here = NEW RP content: fully
terminate Minecraft.Windows.exe and relaunch to pick them up.

Multiple variants per event work engine-side: add e.g. taxi_1/taxi_2 entries to
the event's "sounds" array in sound_definitions.json and Bedrock picks one at
random per play (non-repetitive audio, no script change needed).
