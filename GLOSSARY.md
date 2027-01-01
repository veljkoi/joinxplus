# JOIN12+

Players swipe rows, columns, and diagonals to join tiles of the same color and score points.

## Language

**Demo**

A guided game that shows how to swipe along rows, columns, and diagonals, build **Joined groups**, score points, and reach **Game over**. It leaves the player's game and best score unchanged.

**Game over**

The end of a game when every cell remains occupied after all scoring **Joined groups** have cleared.

**Incoming tile**

The new tile that enters the selected **Swipe line** at the end opposite the swipe direction. Its color and symbol stay hidden until the player commits the swipe.

**Joined group**

All tiles of one color connected by a chain of neighboring cells. Cells are neighbors if they share an edge or a corner, regardless of the tiles on either side of a diagonal.

**Link**

A visible connection between neighboring tiles of the same color. A diagonal **Link** is unnecessary when a matching tile connects the pair through two shared edges. Crossing **Links** do not join different colors.

**Group size badge**

A number showing how many tiles belong to one **Joined group** of 7 or more tiles. During a **Swipe preview**, the badge also shows groups that would score.

**Swipe line**

The entire row, column, or diagonal through the cell where a swipe begins, along the direction of the swipe. A diagonal must span at least two cells to be a **Swipe line**.

**Swipe preview**

A view of the **Links** and **Group size badges** that visible tiles would have if the player completed the swipe. The **Incoming tile** stays hidden and does not count toward any group in the preview.

**Minimum group size**

The fewest tiles a **Joined group** must contain to score and be cleared from the grid.

**Score hit**

A swipe that scores points by clearing one or more **Joined groups**. Each scoring swipe counts once.

**Difficulty level**

A stage that determines how tile counts on the grid influence the colors of new tiles. Early levels favor colors with more tiles, the middle level gives every color equal odds, and late levels favor colors with fewer tiles. The game advances after a set number of **Score hits**, up to the configured number of increases.
