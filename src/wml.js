import SoundFont from '@logue/sf2synth';
import '@logue/sf2synth/dist/style.css';

/** sf2synth.js Option */
const options = {
  // Show Keyboard
  drawSynth: true,
  // Target dom id
  placeholder: 'placeholder',
  // Color Mode (auto, dark, light)
  colorMode: 'auto',
};

document.addEventListener(
  'DOMContentLoaded',
  () => {
    /** @type {typeof import("@logue/sf2synth").default.WebMidiLink} */
    const wml = new SoundFont.WebMidiLink(options);
    // sf2synth.js 0.11.0では、コンストラクタに渡したcolorModeが反映されない
    wml.setColorMode('auto');
    wml.setup(import.meta.env.VITE_SOUNDFONT_URL);
  },
  false
);
