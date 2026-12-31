export default {
  meta: { name: 'repository' },
  rules: {
    'no-comments': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              context.report({ loc: comment.loc, message: 'Comments are not allowed.' })
            }
          },
        }
      },
    },
  },
}
