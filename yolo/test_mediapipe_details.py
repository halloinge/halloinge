import unittest
from mediapipe_details import contour_loops

class ContourTests(unittest.TestCase):
    def test_disjoint_loops_preserve_every_connection(self):
        edges = {(0, 1), (1, 2), (2, 0), (4, 5), (5, 6), (6, 4)}
        loops = contour_loops(edges)
        self.assertEqual(len(loops), 2)
        self.assertTrue(all(loop[0] == loop[-1] for loop in loops))
        self.assertEqual({tuple(sorted(edge)) for loop in loops for edge in zip(loop, loop[1:])},
                         {tuple(sorted(edge)) for edge in edges})

if __name__ == '__main__':
    unittest.main()
