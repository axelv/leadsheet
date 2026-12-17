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
  description = "Name of the public \"my sounds\" bucket (globally unique)."
  type        = string
}
