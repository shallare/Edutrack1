# Multi-Mascot Selection System Design

## Overview
Allow students to choose their own 3D mascot companion that appears in the MAHOU assistant header and provides personalized study advice.

## Architecture

### 1. Database Schema Changes
Add `mascotte_id` column to `utilisateurs` table with a default value.

### 2. Mascot Catalog (Config-driven)
Define available mascots in a central configuration file with:
- Unique ID
- Display name
- Model file path (GLB)
- Animation names (idle, speak, happy, dance)
- Preview image for selection UI
- Color palette for theme adaptation
- Description/tagline

### 3. API Endpoints
- `GET /etudiant/mascottes` - List available mascots
- `PUT /etudiant/profil` - Update to include `mascotte_id`

### 4. Frontend Components
- **MascotSelector** - Grid of mascot cards for selection
- **Bot3DAvatar** - Updated to accept mascot config
- **StudentSettings** - New "Mascotte" section

### 5. Integration Points
- StudentAssistant header uses selected mascot
- Mascot3D (dashboard) uses selected mascot
- User profile stores preference

## Default Mascots (Anime/Character Style)

| ID | Name | Source | Animations |
|---|---|---|---|
| `default-robot` | Wiico (Robot) | Current mascot.glb | Idle, Wave, ThumbsUp, Dance |
| `pochita` | Pochita | Sketchfab (Chainsaw Man) | Idle, Speak, Happy, Dance |
| `paimon` | Paimon | Custom/Genshin | Idle, Float, Speak, Spin |
| `slime` | Rimuru | Custom/Slime | Idle, Bounce, Speak, Transform |

## File Structure
```
src/
├── config/
│   └── mascots.js           # Mascot catalog configuration
├── components/
│   ├── Bot3DAvatar.jsx      # Updated to support multiple mascots
│   ├── MascotSelector.jsx   # New: mascot selection grid
│   └── MascotCard.jsx       # New: individual mascot card
├── pages/
│   └── StudentSettings.jsx  # Updated: add mascot section
└── services/
    └── api.js               # Updated: mascot API calls
supabase/
├── migrations/
│   └── 20261127000001_add_mascotte_to_users.sql
└── functions/api/index.ts   # Updated: handle mascotte_id in profile
```

## Implementation Steps

1. Create mascot configuration
2. Add database migration
3. Update Supabase Edge Function
4. Update API service
5. Update Bot3DAvatar component
6. Create MascotSelector component
7. Add mascot section to StudentSettings
8. Test integration