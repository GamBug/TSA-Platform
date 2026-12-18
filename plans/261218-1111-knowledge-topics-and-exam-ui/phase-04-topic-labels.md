# Phase 4: Topic labels (CONTENT-110)

1. Migration 039 table `tsa.question_topic_labels` (Phase 5 ships the migration; labels need it).
2. `npm run bank:topics`: label unlabelled served questions in batches with agy, validate codes against the map, write labels to a
   Bank copy; dry-run by default. Studio questions take the writer's codes on publish.
3. Admin coverage shows counts per topic.
4. Rehearse on a `cp -a` copy; the owner applies on the live Bank.
