/* Public notebook content. Keep personal drafts outside this published file.
 * Add your writing to notes: [{ title, body, date }].
 * Add reading notes to papers: [{ title, url, year, summary, takeaway, questions }].
 * Dates use YYYY-MM-DD. Body fields are plain text; newlines are preserved.
 * The initial questions are starter prompts, not the author's research claims.
 */
window.NOTEBOOK_DATA = [
  {
    id: 'robot-manipulation', title: 'Robot Manipulation', subtitle: 'the big question', group: 'root', x: 560, y: 355, width: 252,
    intro: 'A working map of how robots perceive, learn, plan, and interact with the physical world.',
    questions: ['What connects seeing an object to knowing how to manipulate it?', 'How can geometry, learning, and physical interaction inform each other?'],
    notes: [], papers: [], related: ['perception', 'motion-planning', 'learning', 'contact-assembly']
  },
  {
    id: 'perception', title: 'Perception', subtitle: 'see → understand', group: 'perception', parent: 'robot-manipulation', x: 320, y: 205, width: 222, rotation: -4,
    intro: 'Representations of objects, scenes, and interaction possibilities for manipulation.',
    questions: ['Which visual details actually matter for the next action?', 'How should a robot represent uncertainty about what it cannot see?'],
    notes: [], papers: [], related: ['representations', 'pose-estimation', 'affordances']
  },
  {
    id: 'representations', title: '3D Representations', subtitle: 'geometry · parts', group: 'perception', parent: 'perception', x: 118, y: 78, width: 216, rotation: -5,
    intro: 'A place to compare geometric and learned representations of the world.',
    questions: ['What should be represented at the object level, and what at the part level?', 'Which representation makes contact and collision reasoning easier?'],
    notes: [], papers: [], related: ['pose-estimation', 'assembly-planning']
  },
  {
    id: 'pose-estimation', title: 'Object Pose', subtitle: 'pose + uncertainty', group: 'perception', parent: 'perception', x: 107, y: 310, width: 186, rotation: 3,
    intro: 'Object position, orientation, and the ambiguities that matter for a task.',
    questions: ['When are two visually different poses equivalent for manipulation?', 'How could touch help resolve an uncertain visual estimate?'],
    notes: [], papers: [], related: ['tactile', 'representations']
  },
  {
    id: 'affordances', title: 'Affordances', subtitle: 'possible actions', group: 'perception', parent: 'perception', x: 388, y: 65, width: 208, rotation: 3,
    intro: 'Connecting perception to possible grasps, contacts, and actions.',
    questions: ['Can a useful action be inferred without a complete object model?', 'How does the intended task change which surfaces or parts matter?'],
    notes: [], papers: [], related: ['learning', 'contact-assembly']
  },
  {
    id: 'motion-planning', title: 'Motion Planning', subtitle: 'finding a way through', group: 'motion', parent: 'robot-manipulation', x: 815, y: 195, width: 236, rotation: 3,
    intro: 'From a desired interaction to a feasible robot motion.',
    questions: ['How should path geometry and timing be coupled?', 'What needs to change when the environment moves?'],
    notes: [], papers: [], related: ['diffusion', 'trajectory']
  },
  {
    id: 'diffusion', title: 'Diffusion Models', subtitle: 'priors for motion', group: 'motion', parent: 'motion-planning', x: 987, y: 80, width: 220, rotation: -3,
    intro: 'Generative motion priors and their connection to planning and optimization.',
    questions: ['Where should task and dynamics constraints enter the generation process?', 'What would make a motion prior transfer across different geometries?'],
    notes: [], papers: [], related: ['trajectory', 'imitation']
  },
  {
    id: 'trajectory', title: 'Trajectory Optimization', subtitle: 'path · time · dynamics', group: 'motion', parent: 'motion-planning', x: 982, y: 350, width: 250, rotation: 3,
    intro: 'Exploring the relationship between geometric paths, time, and dynamic feasibility.',
    questions: ['Could path and timing be optimized in the same representation?', 'What is the trade-off between fast motion and robustness to model error?'],
    notes: [], papers: [], related: ['diffusion', 'contact-assembly']
  },
  {
    id: 'learning', title: 'Learning & Policies', subtitle: 'examples → actions', group: 'learning', parent: 'robot-manipulation', x: 282, y: 510, width: 252, rotation: 2,
    intro: 'How experience and demonstrations can become reusable manipulation behavior.',
    questions: ['What should be learned, and what can be supplied by geometry or physics?', 'How can a policy recognize situations outside its training experience?'],
    notes: [], papers: [], related: ['imitation', 'vla', 'affordances']
  },
  {
    id: 'imitation', title: 'Imitation Learning', subtitle: 'learn from examples', group: 'learning', parent: 'learning', x: 130, y: 644, width: 240, rotation: -4,
    intro: 'Demonstration data, action representations, and generalization.',
    questions: ['What makes a demonstration useful across different objects?', 'Which failures come from the data, and which from the action representation?'],
    notes: [], papers: [], related: ['diffusion', 'vla']
  },
  {
    id: 'vla', title: 'Vision–Language–Action', subtitle: 'intent → control', group: 'learning', parent: 'learning', x: 405, y: 688, width: 260, rotation: 2,
    intro: 'Connecting visual observations and language instructions to robot actions.',
    questions: ['How much physical detail can a high-level instruction leave unspecified?', 'Where should geometric reasoning enter a general-purpose policy?'],
    notes: [], papers: [], related: ['perception', 'imitation']
  },
  {
    id: 'contact-assembly', title: 'Contact & Assembly', subtitle: 'motion meets matter', group: 'contact', parent: 'robot-manipulation', x: 822, y: 515, width: 254, rotation: -3,
    intro: 'Manipulation in which contact, force, and the relationships between parts matter.',
    questions: ['How can a robot tell whether a contact is useful or obstructive?', 'How should uncertainty change an insertion or assembly strategy?'],
    notes: [], papers: [], related: ['tactile', 'assembly-planning', 'trajectory']
  },
  {
    id: 'tactile', title: 'Force & Touch', subtitle: 'beyond vision', group: 'contact', parent: 'contact-assembly', x: 992, y: 645, width: 222, rotation: 4,
    intro: 'Force and tactile feedback as sources of information during interaction.',
    questions: ['Which contact events should trigger a change in strategy?', 'How can visual and tactile evidence be combined when they disagree?'],
    notes: [], papers: [], related: ['pose-estimation', 'affordances']
  },
  {
    id: 'assembly-planning', title: 'Assembly Planning', subtitle: 'parts · order', group: 'contact', parent: 'contact-assembly', x: 701, y: 690, width: 234, rotation: -2,
    intro: 'Reasoning about how parts fit together and which operations can be performed in sequence.',
    questions: ['What geometric information is needed to rule out an assembly order?', 'How can motion feasibility inform a higher-level sequence planner?'],
    notes: [], papers: [], related: ['representations', 'motion-planning']
  }
];
