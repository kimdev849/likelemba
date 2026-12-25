import fs from 'node:fs';
import path from 'node:path';

const source = 'C:/Users/PC/Desktop/l+/App Icon.png';
const targets = [
  'C:/Users/PC/Desktop/l+/mobile/assets/icon.png',
  'C:/Users/PC/Desktop/l+/mobile/assets/splash-icon.png',
  'C:/Users/PC/Desktop/l+/mobile/assets/android-icon-foreground.png',
  'C:/Users/PC/Desktop/l+/mobile/assets/favicon.png',
  'C:/Users/PC/Desktop/l+/logo.png'
];

if (!fs.existsSync(source)) {
  console.error('Source icon not found at:', source);
  process.exit(1);
}

for (const target of targets) {
  try {
    fs.copyFileSync(source, target);
    console.log('Successfully copied to:', target);
  } catch (err) {
    console.error('Failed to copy to:', target, err);
  }
}
console.log('App icon replacement completed successfully.');
