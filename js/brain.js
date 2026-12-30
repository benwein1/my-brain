// The floating brain drawing (original SVG).
export const brainSVG = (id = "b") => `
<svg class="brain" viewBox="0 0 200 165" role="img" aria-label="המוח שלי">
  <defs>
    <radialGradient id="${id}g" cx="40%" cy="35%" r="75%">
      <stop offset="0%" stop-color="#ffd1f0"/>
      <stop offset="45%" stop-color="#c39bff"/>
      <stop offset="100%" stop-color="#6b3fd6"/>
    </radialGradient>
    <linearGradient id="${id}s" x1="0" x2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset="1" stop-color="#ffe0f5" stop-opacity=".6"/>
    </linearGradient>
  </defs>
  <path fill="url(#${id}g)" stroke="#ffffff55" stroke-width="2" d="M42,112 C20,108 8,88 16,70 C7,52 22,30 44,32 C48,14 74,6 92,17 C106,4 136,6 146,24 C167,18 188,37 182,58 C197,72 191,99 172,106 C170,123 151,133 135,126 C125,141 100,143 89,130 C77,141 53,137 50,122 C44,121 41,117 42,112 Z"/>
  <path fill="#7c4ae0" opacity=".55" d="M135,126 C150,133 170,123 172,106 C160,118 146,121 135,126 Z"/>
  <g class="gyri" stroke="url(#${id}s)">
    <path d="M44,32 C56,44 49,58 62,67"/>
    <path d="M92,17 C86,33 100,43 94,59"/>
    <path d="M146,24 C134,38 146,51 135,64"/>
    <path d="M16,70 C34,70 39,85 55,85"/>
    <path d="M182,58 C166,62 160,76 168,87"/>
    <path d="M62,67 C74,76 85,70 94,59 C104,72 120,73 135,64 C146,70 154,66 160,58"/>
    <path d="M55,85 C70,96 89,92 100,101 C114,92 134,99 150,90"/>
    <path d="M89,130 C94,117 108,113 113,101"/>
    <path d="M50,122 C58,110 70,112 76,103"/>
    <path d="M150,90 C155,100 166,98 172,106"/>
    <path d="M30,52 C40,55 44,48 52,50"/>
    <path d="M118,30 C120,40 112,46 116,52"/>
  </g>
  <circle class="spark" cx="62" cy="67" r="3"/>
  <circle class="spark" cx="135" cy="64" r="3"/>
  <circle class="spark" cx="100" cy="101" r="3"/>
  <circle class="spark" cx="94" cy="59" r="2.6"/>
  <circle class="spark" cx="55" cy="85" r="2.6"/>
</svg>`;
