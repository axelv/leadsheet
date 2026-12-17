variable "project" {
  description = "Google Cloud project ID."
  type        = string
  default     = "leadsheet-app-o310"
}

variable "location" {
  description = "Bucket location. us-central1, us-east1 and us-west1 are the only ones in Cloud Storage's Always Free tier."
  type        = string
  default     = "us-central1"
}

variable "sounds_bucket" {
  description = "Name of the private \"my sounds\" bucket (globally unique)."
  type        = string
}

variable "sound_readers" {
  description = "Google accounts allowed to read the sounds: only people licensed to use them (the MainStage owner)."
  type        = list(string)

  validation {
    condition     = length(var.sound_readers) > 0 && alltrue([for e in var.sound_readers : can(regex("^[^@\\s]+@[^@\\s]+$", e))])
    error_message = "List at least one Google account email."
  }
}
