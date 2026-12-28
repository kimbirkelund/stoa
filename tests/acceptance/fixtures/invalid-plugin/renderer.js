// A plugin in its built form that would work, but for its manifest, which has no name.
export default {
  id: 'invalid',
  activate: () => ({
    sectionTypes: [
      {
        id: 'invalid',
        label: 'invalid',
        defaultWidth: 320,
        create: () => ({ attach: () => {}, detach: () => {}, dispose: () => {} })
      }
    ]
  })
}
