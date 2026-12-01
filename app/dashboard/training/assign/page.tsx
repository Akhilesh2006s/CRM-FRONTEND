import { redirect } from 'next/navigation'

// V1.2 §8.1 (TRAIN-03): schools are no longer assigned to trainers one by one.
// The old assign screen now opens "Assign BDEs to Trainers".
export default function TrainingAssignRedirect() {
  redirect('/dashboard/training/trainers/active')
}
