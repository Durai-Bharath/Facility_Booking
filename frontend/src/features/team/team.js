import bharathD from '../../assets/team/bharath-d.jpg'

/**
 * The students who developed the website, in the order they are shown. Their page is public: add someone only
 * with their consent. Optional: photo (portrait, 4:5; initials without one), built (what they developed),
 * quote (one line in their own words), linkedin and github.
 */
export const TEAM = [
  {
    name: 'Bharath D',
    department: 'ME CSE (Data Science and Cybersecurity)',
    batch: '2025–2027',
    photo: bharathD,
    linkedin: 'https://www.linkedin.com/in/bharath-durai/',
    github: 'https://github.com/Durai-Bharath',
  },
]

/** "Bharath D" → "BD" */
export const initialsOf = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')
