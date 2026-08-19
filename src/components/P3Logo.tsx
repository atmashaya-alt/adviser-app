interface P3LogoProps {
  size?: number
  className?: string
}

export default function P3Logo({ size = 40, className }: P3LogoProps) {
  const h = Math.round(size * 80 / 110)
  return (
    <svg
      width={size} height={h}
      viewBox="0 0 110 80"
      role="img" aria-label="Partridg3 mark"
      className={className}
      style={{ flexShrink: 0 }}
    >
      {/* Tail feathers */}
      <path d="M 27,50 C 18,38 7,24 3,16  C 7,18 16,34 27,54 Z" fill="#C9A96E"/>
      <path d="M 27,50 C 18,38 7,24 3,16  C 5,16 10,22 16,32 Z"  fill="white" opacity="0.20"/>
      <path d="M 22,46 C 20,42 19,40 18,37 C 20,43 22,49 24,52 Z" fill="black" opacity="0.22"/>
      <path d="M 27,53 C 14,49 3,45 0,43  C 4,47 14,51 27,62 Z" fill="#C9A96E" opacity="0.82"/>
      <path d="M 27,53 C 14,49 3,45 0,43  C 1,44 5,46 10,48 Z"  fill="white" opacity="0.16"/>
      <path d="M 33,60 C 22,64 12,67 8,70  C 12,68 22,65 33,64 Z" fill="#C9A96E" opacity="0.65"/>
      {/* Body */}
      <path d="M 100,16 L 83,13 C 77,7 68,5 61,8 C 55,11 49,17 43,24 C 37,31 30,40 27,53 C 25,58 31,66 44,70 C 54,74 68,72 78,64 C 86,56 90,42 87,30 C 86,26 84,24 83,24 Z" fill="#047857"/>
      <path d="M 43,50 C 37,56 30,62 27,53 C 25,58 31,66 44,70 C 52,73 62,72 65,69 C 56,66 46,60 43,50 Z" fill="black" opacity="0.28"/>
      <path d="M 83,13 C 77,7 68,5 61,8 C 57,10 53,14 50,19 C 60,13 74,12 84,20 C 87,23 87,29 87,30 C 89,24 87,17 83,13 Z" fill="white" opacity="0.22"/>
      {/* Wing bar */}
      <path d="M 43,42 C 51,38 63,36 72,33 L 73,39 C 62,44 50,46 43,45 Z" fill="#94A3A8" opacity="0.88"/>
      <path d="M 68,34 C 71,33 73,33 73,33 L 73,39 C 71,39 69,39 68,38 Z" fill="white" opacity="0.20"/>
      {/* Crest */}
      <path d="M 60,9 C 56,2 59,0 62,1 C 67,4 65,9 63,10 Z" fill="#C9A96E"/>
      <path d="M 60,9 C 58,5 59,2 61,1 C 60,3 59,6 60,9 Z"   fill="white" opacity="0.25"/>
      {/* Beak */}
      <path d="M 83,13 L 100,16 L 83,24 Z" fill="#C9A96E"/>
      <path d="M 83,13 L 100,16 L 95,15 Z" fill="white" opacity="0.20"/>
      <path d="M 83,20 L 95,17 L 83,24 Z"  fill="black" opacity="0.18"/>
      {/* Eye */}
      <circle cx="73"   cy="18"   r="3.8" fill="white"/>
      <circle cx="73.5" cy="19"   r="2"   fill="#0B1912"/>
      <circle cx="72"   cy="17.2" r="1"   fill="white"/>
      {/* Legs */}
      <line x1="46" y1="70" x2="44" y2="77" stroke="#C9A96E" strokeWidth="2"   strokeLinecap="round"/>
      <line x1="44" y1="77" x2="38" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="44" y1="77" x2="44" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="44" y1="77" x2="50" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="60" y1="70" x2="62" y2="77" stroke="#C9A96E" strokeWidth="2"   strokeLinecap="round"/>
      <line x1="62" y1="77" x2="56" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="62" y1="77" x2="62" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="62" y1="77" x2="68" y2="79" stroke="#C9A96E" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  )
}
