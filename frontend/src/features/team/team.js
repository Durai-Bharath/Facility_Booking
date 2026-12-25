import bharathD from '../../assets/team/bharath-d.jpg'
import pranavVarshan from '../../assets/team/pranav-varshan.jpg'

/**
 * The students who developed the website, in the order they are shown. Their page is public: add someone only
 * with their consent. Optional: department, batch, photo (portrait, 4:5; initials without one), linkedin
 * and github.
 */
export const TEAM = [
  {
    name: 'A.T.Pranav varshan',
    department: 'ME CSE (Data Science and Cybersecurity)',
    batch: '2025–2027',
    photo: pranavVarshan,
    linkedin: 'https://www.linkedin.com/in/pranavvarshan08',
    github: 'https://github.com/Pranavvarshan08',
  },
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
