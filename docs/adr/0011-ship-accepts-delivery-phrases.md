# ship accepts delivery phrases

`git:ship` keeps [one skill and two end points](0006-ship-is-one-git-skill-with-two-end-points.md)
but now accepts a spoken or typed delivery phrase anywhere in a request, so the user can dictate the
whole request without command syntax. Because
[an invocation authorizes the whole delivery](0007-a-ship-invocation-authorizes-the-whole-delivery.md),
this phrase-triggered skill checks the user's instruction before acting even if the model has
already loaded it. That check preserves the user's choice to start delivery without asking twice or
letting a workflow hand off make the choice.
