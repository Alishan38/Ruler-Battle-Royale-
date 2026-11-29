# Registan Royale — 3D Offline Mobile Battle Royale

A high-fidelity, fully offline 3D third-person battle royale shooter built for mobile browsers and Progressive Web App (PWA) installation.

## Features
- **Mobile Optimized Touch Controls**: Virtual joystick, fire button, jump, crouch, prone, ADS zoom, reload, throwables, vehicle drive/exit, and cover wall deployment.
- **50-Player AI Bot Combat**: Squadmates, enemies, safe zone shrinking, airdrops, and zombie survival waves.
- **Realistic Graphics & PBR Shaders**: Subsurface scattering skin shaders, dynamic cloth physics on clothing sashes reacting to movement and wind, and atmospheric day-night lighting.
- **Procedural Kill-Cam Replay**: Cinematic attacker tracking camera view when eliminated.
- **Vehicles & Destructible Cover**: Drivable jeeps and motorbikes with physics, and instant brick cover walls.

---

## 🚀 Easy GitHub Deployment & Mobile Setup

### Step 1: Create a GitHub Repository
1. Go to [GitHub](https://github.com) and create a new repository (e.g., `registan-royale`).
2. Keep it **Public** (required for free GitHub Pages deployment).

### Step 2: Push Code to GitHub
Open your terminal in the project directory and run:
```bash
git init
git add .
git commit -m "Initial mobile battle royale game release"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY_NAME.git
git push -u origin main
```

### Step 3: Enable GitHub Pages
1. In your GitHub repository, go to **Settings** -> **Pages**.
2. Under **Build and deployment**, select **Source**: `GitHub Actions`.
3. The included GitHub Action workflow (`.github/workflows/deploy.yml`) will automatically build and deploy your game within ~60 seconds.
4. Open the generated GitHub Pages URL on your mobile phone or desktop browser to play!

### Step 4: Install as Mobile App (PWA)
- Open the deployed game URL in **Chrome** (Android) or **Safari** (iOS).
- Tap **"Add to Home Screen"** or **"Install App"** to run it fullscreen like a native mobile game.
