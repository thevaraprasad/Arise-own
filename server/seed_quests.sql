USE arise;



DELETE FROM quests;

INSERT INTO quests (day_type, exercise_name, target_sets, target_reps, order_index) VALUES
('push','Barbell Bench Press',4,8,1),
('push','Overhead Shoulder Press',3,10,2),
('push','Incline Dumbbell Press',3,10,3),
('push','Lateral Raises',3,15,4),
('push','Triceps Pushdown',3,12,5),

('pull','Barbell Row',4,8,1),
('pull','Lat Pulldown',3,10,2),
('pull','Seated Cable Row',3,10,3),
('pull','Face Pulls',3,15,4),
('pull','Barbell Biceps Curl',3,12,5),

('legs','Barbell Squat',4,8,1),
('legs','Romanian Deadlift',3,10,2),
('legs','Leg Press',3,12,3),
('legs','Leg Curl',3,12,4),
('legs','Standing Calf Raise',4,15,5),

('upper','Barbell Bench Press',4,8,1),
('upper','Barbell Row',4,8,2),
('upper','Overhead Shoulder Press',3,10,3),
('upper','Lat Pulldown',3,10,4),
('upper','Barbell Biceps Curl',3,12,5),
('upper','Triceps Pushdown',3,12,6),

('lower','Barbell Squat',4,8,1),
('lower','Romanian Deadlift',3,10,2),
('lower','Leg Press',3,12,3),
('lower','Leg Curl',3,12,4),
('lower','Standing Calf Raise',4,15,5),

('full_body','Barbell Squat',3,8,1),
('full_body','Barbell Bench Press',3,8,2),
('full_body','Barbell Row',3,8,3),
('full_body','Overhead Shoulder Press',3,10,4),
('full_body','Romanian Deadlift',3,10,5);