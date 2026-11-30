from django.db import models


class Branch(models.Model):
    """Represents a physical pharmacy branch."""

    name = models.CharField(max_length=150)
    code = models.CharField(max_length=32, unique=True)
    address = models.TextField()
    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        verbose_name_plural = 'branches'

    def __str__(self) -> str:
        return f'{self.name} ({self.code})'
