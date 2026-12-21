;; Daybook's application controller. Days are calendar-day numbers, independent
;; of the host's timezone. The browser supplies text, I/O and DOM primitives.
(module
  (import "ui" "load" (func $load (param i32)))
  (import "ui" "begin" (func $begin (param i32 i32 i32)))
  (import "ui" "count" (func $count (result i32)))
  (import "ui" "category" (func $category (param i32) (result i32)))
  (import "ui" "done" (func $done (param i32) (result i32)))
  (import "ui" "starred" (func $starred (param i32) (result i32)))
  (import "ui" "row" (func $row (param i32 i32)))
  (import "ui" "finish" (func $finish (param i32 i32 i32)))
  (import "ui" "write" (func $write (param i32 i32 i32)))

  (global $day (mut i32) (i32.const 0))
  (global $filter (mut i32) (i32.const 0))
  (global $folded (mut i32) (i32.const 0))

  (func $render (export "render")
    (local $i i32) (local $total i32) (local $complete i32) (local $group i32)
    (call $begin (global.get $day) (global.get $filter) (global.get $folded))
    ;; Stable partitions: starred, open, completed. One scan, including
    ;; completed rows in the day's progress when that section is folded.
    (block
      (loop
        (br_if 1 (i32.ge_u (local.get $i) (call $count)))
        (if (i32.or (i32.eqz (global.get $filter))
                    (i32.eq (global.get $filter) (call $category (local.get $i))))
          (then
            (local.set $total (i32.add (local.get $total) (i32.const 1)))
            (if (call $done (local.get $i))
              (then
                (local.set $complete (i32.add (local.get $complete) (i32.const 1)))
                (if (i32.eqz (global.get $folded))
                  (then (call $row (local.get $i) (i32.const 2)))))
              (else
                (local.set $group (i32.eqz (call $starred (local.get $i))))
                (call $row (local.get $i) (local.get $group))))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br 0)))
    (call $finish (local.get $total) (local.get $complete)
      (i32.div_u (i32.mul (local.get $complete) (i32.const 100))
        (select (local.get $total) (i32.const 1) (local.get $total)))))

  (func $open (export "open") (param $date i32)
    (if (i32.and (i32.ge_s (local.get $date) (i32.const -354285))
                 (i32.le_s (local.get $date) (i32.const 2932896)))
      (then
        (global.set $day (local.get $date))
        (global.set $folded (i32.const 0))
        (call $load (global.get $day)))))

  (func $step (export "step") (param $delta i32)
    (call $open (i32.add (global.get $day) (local.get $delta))))

  (func $filterBy (export "filterBy") (param $id i32)
    (global.set $filter (local.get $id))
    (call $render))

  (func $fold (export "fold")
    (global.set $folded (i32.eqz (global.get $folded)))
    (call $render))

  (func $toggle (export "toggle") (param $index i32) (param $star i32)
    (if (i32.lt_u (local.get $index) (call $count))
      (then
        (call $write (local.get $index) (local.get $star)
          (i32.eqz (select (call $starred (local.get $index))
                           (call $done (local.get $index)) (local.get $star)))))))
)
